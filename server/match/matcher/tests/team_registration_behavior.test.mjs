import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ existing: vi.fn(), write: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchExistingTeamMapKeys: mocks.existing, upsertTeamPlatformMaps: mocks.write }));
import { AUTO_REGISTER_PLATFORMS as platforms, autoRegisterTeams as register } from "../ops/auto_register_teams.ts";
const originalPlatforms = [...platforms];
const row = (overrides = {}) => ({ SourceGameID: "1", HomeID: "h", Home: " Home ", AwayID: "a", Away: "Away", ...overrides });
const many = count => ({ TF: Array.from({ length: count }, (_, i) => row({ HomeID: `h${i}`, AwayID: null })) });
beforeEach(() => { mocks.existing.mockReset().mockResolvedValue(new Set()); mocks.write.mockReset().mockResolvedValue(undefined); vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); platforms.clear(); for (const name of originalPlatforms) platforms.add(name); });
const candidates = () => [...mocks.existing.mock.calls[0][0].values()];

describe("team auto registration behavior preserved during TS migration", () => {
  it("retains the exact supported platform names and insertion order", () => {
    assert.deepEqual([...platforms], ["TF", "OB", "RAY", "IA", "PB", "Stake", "Polymarket", "PredictFun", "Limitless"]);
  });
  it("skips empty inputs and unsupported or differently cased platforms without DB calls", async () => {
    for (const input of [null, undefined, {}, { tf: [row()], IMT: [row({ SourceGameID: "43" })] }]) assert.deepEqual(await register(input), { scanned: 0, registered: 0 });
    assert.equal(mocks.existing.mock.calls.length, 0);
  });
  it("accepts array and keyed row buckets and preserves home-before-away order", async () => {
    const result = await register({ TF: { first: row(), absent: null }, IA: [row({ SourceGameID: "3" })] });
    assert.deepEqual(result, { scanned: 4, registered: 4 });
    assert.deepEqual([...mocks.existing.mock.calls[0][0].keys()], ["TF:h", "TF:a", "IA:h", "IA:a"]);
    assert.equal(candidates()[0].venue_name, "Home");
  });
  it("uses nullish alias priority and retains zero IDs and falsy-name fallback", async () => {
    await register({ TF: [row({ HomeID: 0, home_id: "unused", Home: "", home: "unused", AwayID: null, away_id: "fallback", Away: false })] });
    assert.deepEqual(candidates().map(r => [r.venue_team_id, r.venue_name]), [["0", "0"], ["fallback", "fallback"]]);
  });
  it("keeps the first duplicate per platform, even across games and Teams entries", async () => {
    await register({ TF: [row({ HomeID: "same", Home: "first", AwayID: "same", Teams: [{ TeamID: "same", Name: "later" }] }), row({ HomeID: "same", Home: "last", AwayID: null })], IA: [row({ SourceGameID: "3", HomeID: "same", AwayID: null })] });
    assert.deepEqual(candidates().map(r => [r.venue, r.venue_team_id, r.venue_name]), [["TF", "same", "first"], ["IA", "same", "Home"]]);
  });
  it("skips unrecognized games before touching malformed Teams", async () => {
    const value = row({ SourceGameID: "not-a-game" }); Object.defineProperty(value, "Teams", { get() { throw Error("must not read"); } });
    assert.deepEqual(await register({ TF: [value] }), { scanned: 0, registered: 0 });
  });
  it("PB normalizes prefixes and suffixes and honors per-team GameID for stored IDs", async () => {
    await register({ PB: [row({ SourceGameID: "cs-go", HomeID: "cs2:home", AwayID: "away@old", Teams: [{ TeamID: "team", GameID: "dota2", Name: "Dota team" }] })] });
    assert.deepEqual(candidates().map(r => [r.venue_team_id, r.game]), [["home@cs2", "cs2"], ["away@cs2", "cs2"], ["team@dota-2", "cs2"]]);
  });
  it("collects Teams arrays and JSON arrays with historical field aliases", async () => {
    await register({ TF: [row({ HomeID: null, AwayID: null, Teams: [{ teamId: 0, team_name: " Zero " }, { id: "x", TeamName: "X" }] }), row({ HomeID: null, AwayID: null, teams: JSON.stringify([{ team_id: "y", name: "Y" }]), Teams: null })] });
    assert.deepEqual(candidates().map(r => [r.venue_team_id, r.venue_name]), [["0", "Zero"], ["x", "X"], ["y", "Y"]]);
  });
  it("ignores invalid JSON and retains iterable JSON string behavior", async () => {
    for (const Teams of ["bad json", '"text"', false, 7, {}]) assert.deepEqual(await register({ TF: [row({ HomeID: null, AwayID: null, Teams })] }), { scanned: 0, registered: 0 });
  });
  it("preserves failures for valid non-iterable JSON and null team entries", async () => {
    for (const Teams of ["null", "{}", "1", [null]]) await assert.rejects(register({ TF: [row({ Teams })] }), TypeError);
    assert.equal(mocks.existing.mock.calls.length, 0);
  });
  it("drops blank IDs and falls back from blank names to normalized IDs", async () => {
    await register({ TF: [row({ HomeID: "  ", AwayID: " a ", Away: "  ", Teams: [{ TeamID: false, Name: 0 }] })] });
    assert.deepEqual(candidates().map(r => [r.venue_team_id, r.venue_name]), [["a", "a"], ["false", "false"]]);
  });
  it("filters existing keys and reports scanned candidates before filtering", async () => {
    mocks.existing.mockResolvedValue(new Set(["TF:h"]));
    assert.deepEqual(await register({ TF: [row()] }), { scanned: 2, registered: 1 });
    assert.deepEqual(mocks.write.mock.calls[0][0].map(r => r.venue_team_id), ["a"]);
  });
  it("does not write or log when all candidates already exist", async () => {
    mocks.existing.mockResolvedValue(new Set(["TF:h", "TF:a"]));
    assert.deepEqual(await register({ TF: [row()] }), { scanned: 2, registered: 0 });
    assert.equal(mocks.write.mock.calls.length, 0); assert.equal(console.log.mock.calls.length, 0);
  });
  it("writes only pending mapping fields, no canonical ID, using ignoreDuplicates", async () => {
    await register({ TF: [row({ AwayID: null })] });
    assert.deepEqual(mocks.write.mock.calls, [[[ { venue: "TF", venue_team_id: "h", venue_name: "Home", game: "cs2", source: "auto", confidence: 1 } ], { ignoreDuplicates: true }]]);
    assert.equal(Object.hasOwn(candidates()[0], "gb_team_id"), false);
  });
  for (const count of [199, 200, 201, 400, 401]) it(`preserves sequential 200-row batch boundaries for ${count} candidates`, async () => {
    assert.deepEqual(await register(many(count)), { scanned: count, registered: count });
    assert.deepEqual(mocks.write.mock.calls.map(([batch]) => batch.length), count === 199 ? [199] : Array.from({ length: Math.ceil(count / 200) }, (_, i) => Math.min(200, count - i * 200)));
    assert.deepEqual(mocks.write.mock.calls.flatMap(([batch]) => batch).map(r => r.venue_team_id), Array.from({ length: count }, (_, i) => `h${i}`));
  });
  it("waits for each batch before calling the next", async () => {
    let release, entered; const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
    mocks.write.mockImplementationOnce(async () => { entered(); await gate; });
    const pending = register(many(201)); await started; assert.equal(mocks.write.mock.calls.length, 1); release(); await pending; assert.equal(mocks.write.mock.calls.length, 2);
  });
  it("propagates existing-key read failures without writing", async () => {
    const error = Error("read fixture"); mocks.existing.mockRejectedValue(error); await assert.rejects(register(many(1)), value => value === error); assert.equal(mocks.write.mock.calls.length, 0);
  });
  it("a later batch failure stops later writes and emits no success log", async () => {
    const error = Error("write fixture"); mocks.write.mockResolvedValueOnce(undefined).mockRejectedValueOnce(error);
    await assert.rejects(register(many(401)), value => value === error); assert.equal(mocks.write.mock.calls.length, 2); assert.equal(console.log.mock.calls.length, 0);
  });
  it("counts attempted batch rows regardless of resolved DB return values", async () => {
    mocks.write.mockResolvedValue({ inserted: 0 }); assert.deepEqual(await register(many(1)), { scanned: 1, registered: 1 });
  });
  it("retains mutation visibility across the existing DB boundary", async () => {
    mocks.existing.mockImplementation(async map => { const r = map.get("TF:h"); r.platform = r.venue; r.venue = undefined; return new Set(["TF:h"]); });
    assert.deepEqual(await register({ TF: [row()] }), { scanned: 2, registered: 1 });
    mocks.existing.mockResolvedValue(new Set()); mocks.write.mockImplementation(async batch => { batch.length = 0; });
    assert.deepEqual(await register(many(2)), { scanned: 2, registered: 0 });
  });
  it("propagates logging errors after writes have completed", async () => {
    const error = Error("log fixture"); console.log.mockImplementation(() => { throw error; });
    await assert.rejects(register(many(1)), value => value === error); assert.equal(mocks.write.mock.calls.length, 1);
  });
  it("keeps exported platform-set mutability and the original log label", async () => {
    platforms.delete("TF"); assert.deepEqual(await register(many(1)), { scanned: 0, registered: 0 });
    platforms.add("IMT"); await register({ IMT: [row({ SourceGameID: "43", AwayID: null })] });
    assert.match(console.log.mock.calls[0][0], /TF\/OB\/RAY\/IA\/PB\/Stake\/Polymarket\/PredictFun\/Limitless/);
  });
});
