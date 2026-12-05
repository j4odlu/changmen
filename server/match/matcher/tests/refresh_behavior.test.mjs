import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ pass: vi.fn() }));
vi.mock("../compose/pipeline.ts", () => ({ runMatchPass: mocks.pass }));
import { refreshExistingMatches as refresh } from "../compose/refresh_matches.ts";

const source = (extra = {}) => ({ Type: "OB", BetID: "old", HomeID: "h", AwayID: "a", HomeOdds: 1.8, AwayOdds: 2, HomeMarketID: "hm", AwayMarketID: "am", Status: "Normal", ...extra });
const stored = (extra = {}) => ({ id: 7, merge_key: "key", title: "Alpha vs Beta", game: "CS2", game_id: "3", start_time: "1700000000", bo: 3, round: 0, round_start: 1, matchs: { OB: "o", RAY: "r" }, reverse: [], home_gb_team_id: "100", away_gb_team_id: "200", bets: [{ ID: 10, Map: 0, Sources: { OB: source() } }], ...extra });
const current = (extra = {}) => ({ ID: 7, Title: "Alpha vs Beta", Matchs: { OB: "o", RAY: "r" }, Reverse: [], HomeGbTeamId: "100", AwayGbTeamId: "200", Bets: [{ Map: 0, Sources: {} }], ...extra });
const snapshot = (matches = {}, rows = [stored()]) => ({ matches, clientRows: rows, bets: {}, timers: {} });
beforeEach(() => { mocks.pass.mockReset().mockImplementation(list => ({ info: list })); });

describe("existing match refresh behavior preserved during TS migration", () => {
  it("clones existing results deeply while retaining aliases inside each cloned row", () => {
    const shared = { value: 1 }, row = current({ Bets: [], one: shared, two: shared });
    const [out] = refresh([row], snapshot({}, [])); assert.notEqual(out, row); assert.equal(out.one, out.two); assert.notEqual(out.one, shared);
  });
  it("keeps Map insertion order while the last numerically equal ID replaces its value", () => {
    const rows = [current({ ID: "07", Title: "first" }), current({ ID: 8 }), current({ ID: 7, Title: "last" })];
    const out = refresh(rows, snapshot({}, [])); assert.deepEqual(out.map(r => [r.ID, r.Title]), [[7, "last"], [8, "Alpha vs Beta"]]);
  });
  it("converts ended IDs numerically including NaN and filters existing results", () => {
    assert.deepEqual(refresh([current({ ID: "bad" }), current()], snapshot({}, []), { endedIds: ["bad", "07"] }), []);
  });
  it("does not reconstruct a stored row whose ID is already in the input", () => {
    const row = stored(); Object.defineProperty(row, "start_time", { get() { throw Error("must not read"); } });
    assert.equal(refresh([current()], snapshot({}, [row]))[0].ID, 7);
  });
  it("uses strict nullish ended fields for refresh eligibility, including the empty-string distinction", () => {
    for (const value of ["", 0, false, 1]) for (const key of ["ended_at", "endedAt"]) assert.deepEqual(refresh([], snapshot({}, [stored({ [key]: value })])), []);
    for (const ended_at of [undefined, null]) assert.equal(refresh([], snapshot({}, [stored({ ended_at })])).length, 1);
  });
  it("reconstructs missing rows with Number conversions, cloned bets and preserved metadata", () => {
    const row = stored({ id: "07" }), before = structuredClone(row), [out] = refresh([], snapshot({}, [row]));
    assert.equal(out.ID, 7); assert.equal(out.StartTime, 1700000000); assert.equal(out.MergeKey, "key"); assert.equal(out.Bets[0].ID, 10); assert.notEqual(out.Bets, row.bets); assert.deepEqual(row, before);
    assert.deepEqual(out.Matchs, row.matchs); assert.equal(mocks.pass.mock.calls.length, 0);
  });
  it("batches gaps using available links only and forwards snapshot references and remaining options", () => {
    const input = snapshot({ RAY: { r: { SourceMatchID: "r" } } }), opts = { endedIds: [99], stickyOrientation: true, custom: { tag: 1 }, allowExistingSingle: false };
    let submittedLinks; mocks.pass.mockImplementation(list => { submittedLinks = structuredClone(list[0].Matchs); return { info: list }; });
    const out = refresh([], input, opts), [, passed, options] = mocks.pass.mock.calls[0];
    assert.deepEqual(submittedLinks, { RAY: "r" }); assert.equal(passed.clientRows, input.clientRows); assert.equal(passed.bets, input.bets); assert.notEqual(passed.matches, input.matches); assert.equal(passed.matches.RAY.r, input.matches.RAY.r);
    assert.deepEqual(options, { stickyOrientation: true, custom: opts.custom, allowExistingSingle: true }); assert.equal(options.custom, opts.custom); assert.equal(Object.hasOwn(options, "endedIds"), false); assert.deepEqual(out[0].Matchs, { OB: "o", RAY: "r" });
  });
  it("does not reinsert a gap removed by the existing Match pass", () => {
    mocks.pass.mockReturnValue({ info: [] }); assert.deepEqual(refresh([], snapshot({ OB: { o: { SourceMatchID: "o" } } })), []);
  });
  it("keeps pass output identity and allows pass IDs to replace existing values", () => {
    const returned = current({ ID: 8, marker: "pass" }); mocks.pass.mockReturnValue({ info: [returned] });
    const out = refresh([current({ ID: 8 })], snapshot({ OB: { o: { SourceMatchID: "o" } } })); assert.equal(out.length, 1); assert.equal(out[0], returned);
  });
  it("locks missing source fields while preserving bet and market identifiers", () => {
    const [out] = refresh([current()], snapshot()); const locked = out.Bets[0].Sources.OB;
    assert.deepEqual(locked, { ...source(), Type: "OB", Status: "Locked", HomeID: "", AwayID: "", HomeOdds: 0, AwayOdds: 0 });
  });
  it("does not retain a previous source after the platform source ID changes", () => {
    const [out] = refresh([current({ Matchs: { OB: "different" } })], snapshot()); assert.equal(out.Matchs.OB, "different"); assert.equal(out.Bets[0].Sources.OB, undefined);
  });
  it("retains an unchanged source only when its current platform match is unavailable", () => {
    const fresh = source({ BetID: "fresh", HomeOdds: 3 }); const [out] = refresh([current({ Bets: [{ Map: 0, Sources: { OB: fresh } }] })], snapshot({ OB: { o: { SourceMatchID: "o" } } }));
    assert.deepEqual(out.Bets[0].Sources.OB, fresh); assert.equal(out.Bets[0].Sources.OB.Status, "Normal");
  });
  it("merges numeric Map equivalents and sorts by numeric map number", () => {
    const row = stored({ bets: [{ Map: "1", Sources: { OB: source() } }, { Map: -1, Sources: { OB: source({ BetID: "negative" }) } }] });
    const [out] = refresh([current({ Bets: [{ Map: 2, Sources: {} }, { Map: 1, Sources: {} }] })], snapshot({}, [row]));
    assert.deepEqual(out.Bets.map(b => b.Map), [-1, 1, 2]); assert.equal(out.Bets[1].Sources.OB.BetID, "old");
  });
  it("preserves NaN Map non-equality when finding retained bets", () => {
    const [out] = refresh([current({ Bets: [{ Map: "bad", Sources: {} }] })], snapshot({}, [stored({ bets: [{ Map: "bad", Sources: { OB: source() } }] })])); assert.equal(out.Bets.length, 2);
  });
  it("later stored sources overwrite earlier sources for the same numeric Map", () => {
    const [out] = refresh([current()], snapshot({}, [stored({ bets: [{ Map: 0, Sources: { OB: source({ BetID: "first" }) } }, { Map: "0", Sources: { OB: source({ BetID: "last" }) } }] })])); assert.equal(out.Bets[0].Sources.OB.BetID, "last");
  });
  it("clones missing bets but copies only their missing-platform sources", () => {
    const row = stored({ bets: [{ Map: 2, custom: { value: 1 }, Sources: { OB: source(), RAY: source({ Type: "RAY" }) } }] });
    const [out] = refresh([current({ Bets: [] })], snapshot({ OB: { o: { SourceMatchID: "o" } } }, [row]));
    assert.deepEqual(Object.keys(out.Bets[0].Sources), ["RAY"]); assert.deepEqual(out.Bets[0].custom, { value: 1 }); assert.notEqual(out.Bets[0].custom, row.bets[0].custom);
  });
  it("swaps market identifiers on home-away flips before locking odds and option IDs", () => {
    const [out] = refresh([current({ HomeGbTeamId: "200", AwayGbTeamId: "100" })], snapshot()); const locked = out.Bets[0].Sources.OB;
    assert.equal(locked.HomeMarketID, "am"); assert.equal(locked.AwayMarketID, "hm"); assert.equal(locked.HomeID, ""); assert.equal(locked.HomeOdds, 0); assert(out.Reverse.includes("OB"));
  });
  it("retains the existing truthy guard on stored orientation IDs", () => {
    const row = stored({ home_gb_team_id: 0, away_gb_team_id: "200" }); const [out] = refresh([current({ HomeGbTeamId: "200", AwayGbTeamId: 0 })], snapshot({}, [row])); assert.equal(out.Bets[0].Sources.OB.HomeMarketID, "hm");
  });
  it("combines reversal flags using the existing flip rule and preserves current flags", () => {
    for (const flipped of [false, true]) for (const oldReverse of [[], ["OB"]]) {
      const [out] = refresh([current({ Reverse: ["keep"], ...(flipped ? { HomeGbTeamId: "200", AwayGbTeamId: "100" } : {}) })], snapshot({}, [stored({ reverse: oldReverse })]));
      assert.equal(out.Reverse.includes("OB"), oldReverse.includes("OB") !== flipped); assert(out.Reverse.includes("keep"));
    }
  });
  it("refreshes retained team names and MatchID, preserving truthy custom market names", () => {
    const [out] = refresh([current({ Title: "Beta vs Alpha", Bets: [{ Map: 0, Name: "custom", Sources: {} }, { Map: 2, Name: "", Sources: {} }] })], snapshot());
    assert.equal(out.Bets[0].Name, "custom"); assert.equal(out.Bets[1].Name, "[地图2]-单局-获胜"); for (const bet of out.Bets) { assert.equal(bet.HomeName, "Beta"); assert.equal(bet.AwayName, "Alpha"); assert.equal(bet.MatchID, 7); }
  });
  it("leaves a cloned row without a previous record unchanged by retention", () => {
    const row = current({ Title: "Beta vs Alpha", Bets: [{ Map: 2, Sources: {} }, { Map: 0, Sources: {} }] }); const [out] = refresh([row], snapshot({}, [])); assert.deepEqual(out, row); assert.equal(out.Bets[0].HomeName, undefined);
  });
  it("propagates Match pass failures without mutating caller snapshots", () => {
    const error = Error("pass fixture"), input = snapshot({ OB: { o: { SourceMatchID: "o" } } }), before = structuredClone(input); mocks.pass.mockImplementation(() => { throw error; }); assert.throws(() => refresh([], input), value => value === error); assert.deepEqual(input, before);
  });
  it("retains structuredClone failures even when the result would later be filtered as ended", () => {
    assert.throws(() => refresh([current({ noncloneable() {} })], snapshot({}, []), { endedIds: [7] }), { name: "DataCloneError" });
    assert.throws(() => refresh([], snapshot({}, [stored({ bets: [{ Map: 0, noncloneable() {} }] })])), { name: "DataCloneError" });
  });
  it("retains malformed argument failures rather than adding new defaults", () => {
    assert.throws(() => refresh([], snapshot(), { endedIds: null }), TypeError); assert.throws(() => refresh(undefined, snapshot()), TypeError); assert.throws(() => refresh([], null), TypeError);
  });
});
