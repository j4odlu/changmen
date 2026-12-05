import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "vitest";
import { attachOrphans as attach, mergeClustersByName as merge, reconcileClustersByName as reconcile, AMBIGUOUS_ATTACH_GAP_MS as ambiguity } from "../compose/cluster/reconcile_by_name.ts";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";
const T = 1_800_000_000_000;
const entry = (extra = {}) => ({ platform: "IA", sourceMatchId: "i", rowKey: "IA:i", homeN: "alpha", awayN: "beta", homeName: "Alpha", awayName: "Beta", homeGb: null, awayGb: null, startMs: T, gameCode: "cs2", Game: "CS2", GameID: "3", BO: 3, ...extra });
const row = (extra = {}) => ({ Matchs: { OB: "o" }, Title: "Alpha vs Beta", StartTime: T, GameID: "3", Game: "CS2", BO: 3, MergeKey: "match:name:3:alpha:beta", _clusterBasis: "name", ...extra });
const stats = () => ({ attached: 0, merged: 0, skippedConflict: 0, skippedAmbiguous: 0, skippedBo: 0 });
beforeEach(() => { setTeamPlugin(null); }); afterEach(() => { setTeamPlugin(null); });

describe("name reconciliation behavior preserved during TS migration", () => {
  it("retains the exact ambiguity boundary: strictly less than ten minutes rejects attachment", () => {
    assert.equal(ambiguity, 600_000);
    for (const delta of [599_999, 600_000, 600_001]) {
      const rows = [row(), row({ Matchs: { RAY: "r" }, StartTime: T + delta })], s = stats(), orphan = entry();
      const remaining = attach(rows, [orphan], new Map(), s);
      assert.equal(s.attached, delta < ambiguity ? 0 : 1); assert.equal(s.skippedAmbiguous, delta < ambiguity ? 1 : 0);
      assert.equal(remaining.length, delta < ambiguity ? 1 : 0); if (remaining.length) assert.equal(remaining[0], orphan); else assert.equal(rows[0].Matchs.IA, "i");
    }
  });
  it("rejects equidistant candidates even when one has an ID key", () => {
    const rows = [row({ StartTime: T - 1000 }), row({ Matchs: { RAY: "r" }, StartTime: T + 1000, MergeKey: "match:id:3:1:2", _clusterBasis: "id" })], s = stats();
    attach(rows, [entry()], new Map(), s); assert.equal(s.skippedAmbiguous, 1); assert.equal(s.attached, 0);
  });
  it("retains separate 30-minute name and 60-minute ID attachment windows", () => {
    for (const basis of ["name", "id"]) for (const offset of [1_800_000, 1_800_001, 3_600_000, 3_600_001]) {
      const rows = [row({ _clusterBasis: basis, MergeKey: `match:${basis}:3:x:y` })], s = stats();
      attach(rows, [entry({ startMs: T + offset })], new Map(), s); assert.equal(s.attached, offset <= (basis === "id" ? 3_600_000 : 1_800_000) ? 1 : 0);
    }
  });
  it("requires valid times for attachment and cluster merging", () => {
    for (const StartTime of [undefined, null, 0, "bad"]) {
      const s = stats(); attach([row({ StartTime })], [entry()], new Map(), s); assert.equal(s.attached, 0);
      assert.equal(merge([row({ StartTime }), row({ Matchs: { RAY: "r" } })], new Map(), stats()).length, 2);
    }
  });
  it("uses truthiness for occupied attachment slots including zero and empty strings", () => {
    for (const [slot, allowed] of [[0, true], [false, true], ["", true], [null, true], ["other", false]]) {
      const rows = [row({ Matchs: { IA: slot } })], s = stats(); attach(rows, [entry()], new Map(), s); assert.equal(s.attached, allowed ? 1 : 0);
    }
  });
  it("does not count attachment BO rejection as skippedBo", () => {
    const s = stats(); attach([row({ BO: 1 })], [entry({ BO: 3 })], new Map(), s); assert.deepEqual(s, stats());
  });
  it("can attach to seed rows while preserving their basis", () => {
    const rows = [row({ _clusterBasis: "seed" })], s = stats(); attach(rows, [entry()], new Map(), s); assert.equal(s.attached, 1); assert.equal(rows[0]._clusterBasis, "seed"); assert.equal(rows[0]._reconciled, true);
  });
  it("returns the original array for zero or one direct-merge input row", () => {
    for (const rows of [[], [row()]]) assert.equal(merge(rows, new Map(), stats()), rows);
  });
  it("top-level reconciliation clones row maps shallowly and retains nested payload aliases", () => {
    const bets = [{ tag: 1 }], original = row({ Bets: bets }), result = reconcile([original], []);
    assert.notEqual(result.list[0], original); assert.notEqual(result.list[0].Matchs, original.Matchs); assert.equal(result.list[0].Bets, bets); assert.deepEqual(original, row({ Bets: bets }));
  });
  it("does not merge seed or binding clusters with neighboring name clusters", () => {
    for (const _clusterBasis of ["seed", "binding"]) assert.equal(merge([row({ _clusterBasis }), row({ Matchs: { RAY: "r" } })], new Map(), stats()).length, 2);
  });
  it("applies the 30-minute cluster merge window even for ID-key rows", () => {
    for (const offset of [1_800_000, 1_800_001]) assert.equal(merge([row({ MergeKey: "match:id:3:1:2" }), row({ Matchs: { RAY: "r" }, StartTime: T + offset, MergeKey: "match:id:3:1:2@later" })], new Map(), stats()).length, offset === 1_800_000 ? 1 : 2);
  });
  it("counts conflicting positive BO values but allows unknown BO", () => {
    const s = stats(); assert.equal(merge([row({ BO: 1 }), row({ Matchs: { RAY: "r" }, BO: 3 })], new Map(), s).length, 2); assert.equal(s.skippedBo, 1);
    assert.equal(merge([row({ BO: 0 }), row({ Matchs: { RAY: "r" }, BO: 3 })], new Map(), stats()).length, 1);
  });
  it("preserves asymmetric empty-slot probing and rejects the union conflict", () => {
    const s = stats(), rows = [row({ Matchs: { OB: "" } }), row({ Matchs: { OB: "new" } })];
    assert.equal(merge(rows, new Map(), s).length, 2); assert.equal(s.skippedConflict, 1);
  });
  it("merges equivalent textual source IDs and converts the final union to strings", () => {
    const [out] = merge([row({ Matchs: { OB: 0 } }), row({ Matchs: { OB: "0", RAY: null } })], new Map(), stats()); assert.deepEqual(out.Matchs, { OB: "0", RAY: "null" });
  });
  it("retains the valid A-B component when transitive B-C would conflict with A", () => {
    const rows = [row({ Matchs: { OB: "o" }, MergeKey: "match:id:3:1:2" }), row({ Matchs: { RAY: "r" }, StartTime: T + 1000 }), row({ Matchs: { OB: "other", IA: "i" }, StartTime: T + 2000 })], s = stats();
    const out = merge(rows, new Map(), s); assert.equal(out.length, 2); assert.deepEqual(out[0].Matchs, { OB: "o", RAY: "r" }); assert.equal(s.skippedConflict, 2);
  });
  it("prefers the first ID row and keeps preferred nested metadata", () => {
    const payload = { tag: 1 }, rows = [row({ Matchs: { OB: "o" }, StartTime: T }), row({ Matchs: { RAY: "r" }, StartTime: T + 1000, MergeKey: "match:id:3:1:2", payload })];
    const [out] = merge(rows, new Map(), stats()); assert.equal(out.MergeKey, "match:id:3:1:2"); assert.equal(out.payload, payload); assert.equal(out.StartTime, T + 1000);
  });
  it("chooses member metadata by platform priority, including its temporary BO", () => {
    const entries = [entry({ platform: "OB", sourceMatchId: "o", rowKey: "OB:o", BO: 3 }), entry({ platform: "Polymarket", sourceMatchId: "p", rowKey: "Polymarket:p", homeName: "PM Alpha", BO: 5 })];
    const result = merge([row({ Matchs: { OB: "o" }, BO: 3 }), row({ Matchs: { Polymarket: "p" }, BO: 3 })], new Map(entries.map(e => [e.rowKey, e])), stats());
    assert.equal(result.length, 1); assert.equal(result[0].Title, "PM Alpha vs Beta"); assert.equal(result[0].BO, 5);
  });
  it("unions PB sibling metadata in order, removes the first primary and keeps the first rot", () => {
    const [out] = merge([row({ Matchs: { PB: "primary" }, _pbSiblingSourceMatchIds: ["primary", "two", " two ", "three", 0], _pbRotNum: " r1 " }), row({ Matchs: { IA: "i" }, _pbSiblingSourceMatchIds: ["four"], _pbRotNum: "r2", MergeKey: "match:id:3:1:2" })], new Map(), stats());
    assert.deepEqual(out._pbSiblingSourceMatchIds, ["two", "three", "four"]); assert.equal(out._pbRotNum, "r1");
  });
  it("deletes PB sibling metadata when the union contains only its primary", () => {
    const [out] = merge([row({ Matchs: { PB: "primary" }, _pbSiblingSourceMatchIds: ["primary"] }), row({ Matchs: { IA: "i" } })], new Map(), stats()); assert.equal(Object.hasOwn(out, "_pbSiblingSourceMatchIds"), false); assert.equal(Object.hasOwn(out, "_pbRotNum"), false);
  });
  it("uses name lookup for a GB bridge between different name pairs", () => {
    setTeamPlugin({ lookupGbTeamIdByNormalizedNameForGame: (_game, name) => ({ alpha: "1", beta: "2", other: "1", teams: "2" })[name] });
    const entries = [entry({ platform: "OB", rowKey: "OB:o", sourceMatchId: "o" }), entry({ platform: "RAY", rowKey: "RAY:r", sourceMatchId: "r", homeN: "other", awayN: "teams", homeName: "Other", awayName: "Teams" })];
    assert.equal(merge([row(), row({ Matchs: { RAY: "r" }, Title: "Other vs Teams" })], new Map(entries.map(e => [e.rowKey, e])), stats()).length, 1);
  });
  it("preserves lookup errors and earlier direct attachment mutations", () => {
    const rows = [row()], s = stats(), first = entry(), error = Error("lookup fixture");
    setTeamPlugin({ lookupGbTeamIdByNormalizedNameForGame: () => { throw error; } });
    first.homeGb = "1"; first.awayGb = "2";
    assert.throws(() => attach(rows, [first, entry({ sourceMatchId: "other", rowKey: "IA:other" })], new Map(), s), value => value === error); assert.equal(rows[0].Matchs.IA, "i"); assert.equal(s.attached, 1);
  });
  it("does not roll back an attachment when updating frozen stats fails", () => {
    const rows = [row()]; assert.throws(() => attach(rows, [entry()], new Map(), Object.freeze(stats())), TypeError); assert.equal(rows[0].Matchs.IA, "i"); assert.equal(rows[0]._reconciled, true);
  });
});
