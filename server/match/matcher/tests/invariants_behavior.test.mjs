import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "vitest";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";
import {
  checkHomeSlotConsistency, checkReverseSubsetOfSources, checkBetsWithinPeriods,
  resolveOidToGb, checkNotSamePhysicalSide, checkSourcesMatchLockTeams, checkUnlockedEmpty,
} from "../compose/invariants.ts";
import { GB_NIP, GB_K27, installPlugin, pmOb, pmRay, rawOb, rawRay } from "./fixtures.mjs";

beforeEach(() => installPlugin());
afterEach(() => setTeamPlugin(null));
const matches = { OB: { ob1: pmOb }, RAY: { ray1: pmRay } };
const native = { "OB:0": rawOb, "RAY:0": rawRay };
const row = () => ({ ID: 7, Matchs: { OB: "ob1", RAY: "ray1" }, HomeGbTeamId: GB_NIP, AwayGbTeamId: GB_K27, Reverse: [], Bets: [{ Map: 0, Sources: { OB: { ...rawOb }, RAY: { ...rawRay } } }] });

describe("invariant behavior preserved during TS migration", () => {
  it("checks native IDs according to Reverse, preserving diagnostic text and order", () => {
    const m = row(); m.Reverse = ["OB", "RAY"];
    assert.deepEqual(checkHomeSlotConsistency(m, native), { ok: false, violations: [
      "#7 OB:0: Home/Away mismatch reverse=true got=oid-nip/oid-k27 expect=oid-k27/oid-nip",
      "#7 RAY:0: Home/Away mismatch reverse=true got=roid-nip/roid-k27 expect=roid-k27/roid-nip",
    ] });
    m.Bets[0].Sources.OB = { ...rawOb, HomeID: rawOb.AwayID, AwayID: rawOb.HomeID };
    assert.equal(checkHomeSlotConsistency(m, native).violations.length, 1);
  });

  it("accepts identical Map0 copies and reverse-aware Map0 native fallback without consulting BO", () => {
    const source = { HomeID: "h", AwayID: "a" };
    const m = { ID: 1, Round: 1, BO: 5, Bets: [{ Map: 0, Sources: { OB: source } }, { Map: 2, Sources: { OB: { ...source } } }] };
    assert.deepEqual(checkHomeSlotConsistency(m).violations, ["#1 OB:0: missing native for I1 check"]);
    const stripped = { ID: 1, Reverse: ["Polymarket"], Bets: [{ Map: 3, Sources: { Polymarket: { HomeID: "a", AwayID: "h" } } }] };
    assert.equal(checkHomeSlotConsistency(stripped, { "Polymarket:0": source }).ok, true);
  });

  it("prefers native map rows over Map0 fallback and retains empty-ID coercion", () => {
    const m = { ID: 1, Bets: [{ Map: 2, Sources: { OB: { HomeID: "h", AwayID: "a" } } }] };
    assert.equal(checkHomeSlotConsistency(m, { "OB:0": { HomeID: "h", AwayID: "a" }, "OB:2": { HomeID: "x", AwayID: "y" } }).ok, false);
    assert.equal(checkHomeSlotConsistency({ Bets: [{ Map: 0, Sources: { OB: {} } }] }, { "OB:0": {} }).ok, true);
  });

  it("uses source keys even for null values and preserves duplicate reverse failures", () => {
    const m = { ID: 3, Reverse: ["OB", "gone", "gone", 0], Bets: [{ Sources: { OB: null } }] };
    assert.deepEqual(checkReverseSubsetOfSources(m), { ok: false, violations: ["#3: Reverse has gone but no Sources", "#3: Reverse has gone but no Sources", "#3: Reverse has 0 but no Sources"] });
  });

  it("skips only when periods is not an array and uses coerced subset membership", () => {
    assert.deepEqual(checkBetsWithinPeriods(null), { ok: true, violations: [], skipped: true });
    assert.deepEqual(checkBetsWithinPeriods({ _periods: "0", Bets: [{ Map: 3 }] }), { ok: true, violations: [], skipped: true });
    const m = { ID: 4, _periods: ["invalid", "2", Infinity], Bets: [{ Map: NaN }, { Map: "2" }, { Map: 1 }, { Map: Infinity }, { Map: 1 }] };
    assert.deepEqual(checkBetsWithinPeriods(m), { ok: false, violations: ["#4: Map=1 not in periods [invalid,2,Infinity]", "#4: Map=1 not in periods [invalid,2,Infinity]"] });
    assert.equal(checkBetsWithinPeriods({ _periods: [], Bets: [{ Map: 0 }] }).ok, false);
  });

  it("resolves exact OIDs with nullish venue aliases, preferring Home for duplicate OIDs", () => {
    assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, pmOb), GB_NIP);
    assert.equal(resolveOidToGb("OB", " " + rawOb.HomeID, rawOb, pmOb), null);
    assert.equal(resolveOidToGb("OB", 0, { HomeID: 0 }, pmOb), null);
    assert.equal(resolveOidToGb("OB", "0", { HomeID: 0 }, pmOb), GB_NIP);
    assert.equal(resolveOidToGb("OB", "same", { HomeID: "same", AwayID: "same" }, pmOb), GB_NIP);
    assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, { HomeID: "", home_id: pmOb.HomeID }), null);
    assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, { HomeID: null, home_id: " " + pmOb.HomeID + " " }), GB_NIP);
  });

  it("preserves plugin falsy-ID handling and missing-plugin behavior", () => {
    for (const gb of [undefined, null, 0, "", false]) {
      setTeamPlugin({ lookupById: () => gb });
      assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, pmOb), null);
    }
    setTeamPlugin({ lookupById: () => "0" });
    assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, pmOb), "0");
    setTeamPlugin(null);
    assert.equal(resolveOidToGb("OB", rawOb.HomeID, rawOb, pmOb), null);
  });

  it("detects identical physical sides while keeping strict map selection and skip shape", () => {
    const opts = { platformA: "OB", slotA: "Home", platformB: "RAY", slotB: "Home", nativeByPlatformMap: native, matches };
    assert.deepEqual(checkNotSamePhysicalSide(row(), opts), { ok: false, violations: [`#7: same gb ${GB_NIP} via OB.Home=oid-nip + RAY.Home=roid-nip`], gbA: GB_NIP, gbB: GB_NIP });
    assert.deepEqual(checkNotSamePhysicalSide(row(), { ...opts, map: "0" }), { ok: true, violations: [], skipped: true });
    assert.equal(checkNotSamePhysicalSide(row(), { ...opts, slotB: "Away" }).ok, true);
    assert.deepEqual(checkNotSamePhysicalSide(row(), { ...opts, nativeByPlatformMap: {} }), { ok: true, violations: [], skipped: true });
  });

  it("reports lock-side mismatches in Home/Away order and ignores missing native matches", () => {
    const m = row(); m.HomeGbTeamId = GB_K27; m.AwayGbTeamId = GB_NIP;
    assert.deepEqual(checkSourcesMatchLockTeams(m, { matches, nativeByPlatformMap: native }).violations, [
      `#7 OB: Home slot gb=${GB_NIP} ≠ lock home=${GB_K27}`, `#7 OB: Away slot gb=${GB_K27} ≠ lock away=${GB_NIP}`,
      `#7 RAY: Home slot gb=${GB_NIP} ≠ lock home=${GB_K27}`, `#7 RAY: Away slot gb=${GB_K27} ≠ lock away=${GB_NIP}`,
    ]);
    assert.deepEqual(checkSourcesMatchLockTeams(m, { matches, nativeByPlatformMap: {} }), { ok: true, violations: [] });
    assert.deepEqual(checkSourcesMatchLockTeams({ HomeGbTeamId: 0 }), { ok: true, violations: [], skipped: true });
  });

  it("checks unlocked emptiness only when both lock fields are falsy", () => {
    const m = { ID: 8, Reverse: ["OB"], Bets: [{ Map: "invalid", Sources: { OB: null } }] };
    assert.deepEqual(checkUnlockedEmpty(m), { ok: false, violations: ["#8: unlocked but Reverse nonempty", "#8: unlocked but Sources nonempty map=invalid"] });
    assert.equal(checkUnlockedEmpty({ ...m, HomeGbTeamId: "h" }).ok, true);
    assert.equal(checkUnlockedEmpty({ ID: 8, Reverse: "OB" }).ok, true);
  });

  it("does not mutate frozen rows, bets, sources or option collections", () => {
    const m = row(); m._periods = [0];
    for (const src of Object.values(m.Bets[0].Sources)) Object.freeze(src);
    Object.freeze(m.Bets[0].Sources); Object.freeze(m.Bets[0]); Object.freeze(m.Bets); Object.freeze(m.Reverse); Object.freeze(m._periods); Object.freeze(m);
    const before = structuredClone(m);
    for (const check of [checkHomeSlotConsistency, checkReverseSubsetOfSources, checkBetsWithinPeriods, checkUnlockedEmpty]) check(m, native);
    checkSourcesMatchLockTeams(m, { matches, nativeByPlatformMap: native });
    assert.deepEqual(m, before);
  });

  it("retains malformed-source exceptions and option access timing", () => {
    assert.throws(() => checkHomeSlotConsistency({ Bets: [{ Sources: { OB: null } }] }, { "OB:0": rawOb }), TypeError);
    assert.throws(() => checkBetsWithinPeriods({ _periods: [0], Bets: [null] }), TypeError);
    assert.deepEqual(checkNotSamePhysicalSide({}), { ok: true, violations: [], skipped: true });
    assert.throws(() => checkNotSamePhysicalSide(row(), { platformA: "OB", platformB: "RAY" }), TypeError);
    assert.throws(() => checkSourcesMatchLockTeams(row()), TypeError);
  });
});
