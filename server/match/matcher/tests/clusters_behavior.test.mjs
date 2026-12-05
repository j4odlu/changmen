import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
vi.mock("@changmen/db", () => ({ DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 30_000 }));
import { applyPlatformBindings as bind, bindingCompatibleWithRow as compatible, clusterByGbThenName as cluster, MIN_PLATFORMS } from "../compose/cluster/merge_clusters.ts";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";
const T = 1_800_000_000_000;
const game = { OB: "257578064923863", RAY: "140", IA: "3", TF: "1", PB: "cs2", Polymarket: "cs2" };
const pm = (platform, id, extra = {}) => ({ SourceMatchID: id, SourceGameID: game[platform], Home: "Alpha", Away: "Beta", HomeID: "h", AwayID: "a", StartTime: T, BO: 3, ...extra });
const matches = () => ({ OB: { o: pm("OB", "o") }, RAY: { r: pm("RAY", "r") } });
const row = (extra = {}) => ({ ID: 7, Matchs: { OB: "o" }, Title: "Alpha vs Beta", Bets: [], Reverse: [], ...extra });
const plugin = () => setTeamPlugin({ lookupById: (_platform, id) => ({ h: "1", a: "2", bh: "9", ba: "8", "h@cs2": "1", "a@cs2": "2" })[id] });
beforeEach(() => { plugin(); vi.stubEnv("COMPOSER_PB_ROTNUM_COLLAPSE", "1"); });
afterEach(() => { setTeamPlugin(null); vi.unstubAllEnvs(); });

describe("clustering and binding behavior preserved during TS migration", () => {
  it("requires two platforms for a new cluster", () => { assert.equal(MIN_PLATFORMS, 2); assert.deepEqual(cluster({ OB: { o: pm("OB", "o") } }), []); });
  it("prefers ID grouping and selects display metadata by platform order with OB-only BO", () => {
    const [out] = cluster({ ...matches(), Polymarket: { p: pm("Polymarket", "p", { Home: "PM Alpha", Away: "PM Beta", BO: 5 }) } });
    assert.equal(out._clusterBasis, "id"); assert.equal(out.Title, "PM Alpha vs PM Beta"); assert.equal(out.BO, 3);
    assert.equal(cluster({ RAY: { r: pm("RAY", "r", { BO: 5 }) }, IA: { i: pm("IA", "i", { BO: 7 }) } })[0].BO, 0);
  });
  it("keeps native input rows unchanged while normalizing game IDs", () => {
    const input = matches(), before = structuredClone(input), [out] = cluster(input); assert.equal(out.GameID, "3"); assert.deepEqual(input, before); assert.match(out.MergeKey, /^match:id:3:1:2/);
  });
  it("creates distinct chains for repeated platforms and keeps time-suffixed merge keys", () => {
    const input = { OB: { o: pm("OB", "o"), o2: pm("OB", "o2", { StartTime: T + 7_200_000 }) }, RAY: { r: pm("RAY", "r"), r2: pm("RAY", "r2", { StartTime: T + 7_200_000 }) } };
    const out = cluster(input); assert.equal(out.length, 2); assert.equal(new Set(out.map(r => r.MergeKey)).size, 2); assert(out.every(r => r.MergeKey.includes("@")));
  });
  it("uses the first eligible existing client row to consume seeded sources", () => {
    const out = cluster(matches(), [{ id: 7, merge_key: "first", matchs: { OB: "o", RAY: "r" } }, { id: 8, merge_key: "second", matchs: { OB: "o", RAY: "r" } }]);
    assert.equal(out.length, 1); assert.equal(out[0].ID, 7); assert.equal(out[0].MergeKey, "first");
  });
  it("extends seeds using aligned client IDs even before Matchs has been persisted", () => {
    const input = matches(); input.RAY.r.ClientMatchId = 7;
    const [out] = cluster(input, [{ id: "7", matchs: { OB: "o" }, home_gb_team_id: 0, away_gb_team_id: "0" }]);
    assert.equal(out.ID, 7); assert.equal(out._clusterBasis, "seed"); assert.deepEqual(out.Matchs, { OB: "o", RAY: "r" }); assert.equal(out._seedHomeGb, undefined); assert.equal(out._seedAwayGb, "0");
  });
  it("retains numeric-zero seed coercion and non-finite explicit-link conversion", () => {
    const [zero] = cluster(matches(), [{ id: 0, matchs: {} }]); assert.equal(zero._clusterBasis, "seed"); assert.equal(zero.ID, undefined);
    const [bad] = cluster(matches(), [{ id: "bad", matchs: { OB: "o", RAY: "r" } }]); assert.equal(bad._clusterBasis, "seed"); assert.equal(bad.ID, undefined);
  });
  it("skips sticky-ended seeds including zero and false markers", () => {
    for (const ended_at of [0, false, 1]) { const [out] = cluster(matches(), [{ id: 7, matchs: { OB: "o", RAY: "r" }, ended_at }]); assert.equal(out._clusterBasis, "id"); assert.equal(out.ID, undefined); }
  });
  it("uses PB sibling aliases for existing seeds and retains rot metadata", () => {
    const input = { OB: { o: pm("OB", "o") }, PB: { live: pm("PB", "live", { RotNum: "rot", IsLive: 1 }), pre: pm("PB", "pre", { RotNum: "rot" }) } };
    const [out] = cluster(input, [{ id: 7, matchs: { OB: "o", PB: "pre" } }], { bets: { "PB:live": [{ Map: 0 }], "PB:pre": [{ Map: 2 }] } });
    assert.equal(out._clusterBasis, "seed"); assert.equal(out.Matchs.PB, "live"); assert.equal(out._pbRotNum, "rot"); assert.deepEqual(out._pbSiblingSourceMatchIds, ["pre"]);
  });
  it("returns the same list without filtering when binding input is absent or empty", () => {
    const input = [row()]; for (const bindings of [undefined, null, new Map()]) { const out = bind(input, bindings); assert.equal(out.list, input); assert.equal(out.list.length, 1); }
  });
  it("mutates the existing row but returns a filtered array after processing bindings", () => {
    const item = row(), input = [item], out = bind(input, new Map([["7", [{ platform: "RAY", source_match_id: "r" }]]]), matches());
    assert.notEqual(out.list, input); assert.equal(out.list[0], item); assert.equal(item.Matchs.RAY, "r");
  });
  it("creates a binding row before checking malformed or empty binding lists", () => {
    for (const value of [undefined, null, {}, []]) { const input = []; assert.deepEqual(bind(input, new Map([[7, value]])).list, []); assert.equal(input.length, 1); assert.equal(input[0]._clusterBasis, "binding"); }
  });
  it("retains last binding per platform and historical field aliases", () => {
    const input = [row()], raw = matches(); raw.RAY.last = pm("RAY", "last");
    const out = bind(input, new Map([[7, [{ Platform: "RAY", SourceMatchID: "r" }, { platform: "RAY", sourceMatchId: "last" }]]]), raw); assert.equal(out.list[0].Matchs.RAY, "last");
  });
  it("retains zero and false source IDs while skipping nullish and empty IDs", () => {
    const input = [], raw = { RAY: { false: pm("RAY", "false") } };
    const out = bind(input, new Map([[7, [{ platform: "OB", source_match_id: 0 }, { platform: "RAY", source_match_id: false }, { platform: "IA", source_match_id: null }, { platform: "TF", source_match_id: "" }]]]), raw);
    assert.deepEqual(out.list[0].Matchs, { OB: "0", RAY: "false" });
  });
  it("preserves the empty-row first-binding shortcut and subsequent missing-source rejection", () => {
    const bindings = [{ platform: "OB", source_match_id: "missing" }, { platform: "RAY", source_match_id: "r" }], raw = { RAY: { r: pm("RAY", "r") } };
    assert.equal(bind([], new Map([[7, bindings]]), raw).list.length, 1);
    const reversed = bind([], new Map([[7, [...bindings].reverse()]]), raw); assert.equal(reversed.list.length, 0); assert.equal(reversed.skippedBindings, 1);
  });
  it("uses the first mapped anchor rather than searching later agreeing anchors", () => {
    const raw = matches(); raw.IA = { i: pm("IA", "i", { HomeID: "bh", AwayID: "ba" }) }; raw.TF = { t: pm("TF", "t") };
    assert.equal(compatible(row({ Matchs: { IA: "i", OB: "o" } }), "TF", "t", raw), false);
    assert.equal(compatible(row({ Matchs: { OB: "o", IA: "i" } }), "TF", "t", raw), true);
  });
  it("allows existing source rows without team mappings and rejects missing source rows", () => {
    const raw = matches(); raw.RAY.r.HomeID = "unmapped"; assert.equal(compatible(row(), "RAY", "r", raw), true); assert.equal(compatible(row(), "RAY", "missing", raw), false);
  });
  it("uses numeric map IDs and the last duplicate row when applying bindings", () => {
    const first = row({ ID: 7 }), second = row({ ID: "07" }), out = bind([first, second], new Map([[7, [{ platform: "RAY", source_match_id: "r" }]]]), matches());
    assert.equal(first.Matchs.RAY, undefined); assert.equal(second.Matchs.RAY, "r"); assert.equal(out.list[0], second);
  });
  it("selects PB live primary when enabled and last binding when disabled", () => {
    const raw = { OB: { o: pm("OB", "o") }, PB: { live: pm("PB", "live", { RotNum: "rot", IsLive: 1 }), pre: pm("PB", "pre", { RotNum: "rot" }) } }, bindings = new Map([[7, [{ platform: "PB", source_match_id: "live" }, { platform: "PB", source_match_id: "pre" }]]]);
    const bets = { "PB:live": [{ Map: 0 }], "PB:pre": [{ Map: 2 }] };
    for (const pbRotnumCollapse of [true, false]) assert.equal(bind([row({ Matchs: { OB: "o", PB: "pre" } })], bindings, raw, { bets, pbRotnumCollapse }).list[0].Matchs.PB, pbRotnumCollapse ? "live" : "pre");
    vi.stubEnv("COMPOSER_PB_ROTNUM_COLLAPSE", "0"); assert.equal(bind([row()], bindings, raw, { bets }).list[0].Matchs.PB, "pre");
  });
  it("keeps previous mutations if a later binding lookup throws", () => {
    const input = [row()], raw = matches(), error = Error("lookup fixture"); Object.defineProperty(raw, "IA", { get() { throw error; }, enumerable: true });
    assert.throws(() => bind(input, new Map([[7, [{ platform: "RAY", source_match_id: "r" }, { platform: "IA", source_match_id: "i" }]]]), raw), value => value === error); assert.equal(input[0].Matchs.RAY, "r");
  });
  it("does not copy or repair frozen existing Matchs objects", () => {
    assert.throws(() => bind([row({ Matchs: Object.freeze({ OB: "o" }) })], new Map([[7, [{ platform: "RAY", source_match_id: "r" }]]]), matches()), TypeError);
  });
});
