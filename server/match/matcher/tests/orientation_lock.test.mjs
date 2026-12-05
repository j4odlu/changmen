import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";
import {
  LOCK_ANCHOR_PLATFORMS, findPlatformMatch, isStickyOrientationEnabled,
  parseLockedGb, pickLockFromAnchors, resolveOrientationLock,
  sameTeamPair, sideModeAgainstLock, teamIdsFromPm, titleFromLock,
} from "../compose/sides/orientation_lock.ts";

const names = { "101": "Alpha", "202": "Beta", "303": "Gamma", "404": "Delta" };
const ids = { h: "101", a: "202", x: "303", y: "404" };
const envKeys = ["MATCH_COMPOSER_STICKY_ORIENTATION", "MATCH_PROJECTOR_STICKY_ORIENTATION", "MATCH_COMPOSER_REANCHOR", "MATCH_PROJECTOR_REANCHOR"];
function installLookup() {
  setTeamPlugin({
    lookupById: (_platform, id) => ids[String(id).split("@")[0]] ?? null,
    lookupCanonicalName: id => names[id] ?? null,
  });
}
function source(platform, home = "h", away = "a", extra = {}) {
  return { SourceMatchID: platform, SourceGameID: platform === "PB" ? "cs2" : "3", HomeID: home, AwayID: away, Home: names[ids[home]] ?? "Unknown A", Away: names[ids[away]] ?? "Unknown B", ...extra };
}
beforeEach(() => {
  for (const key of envKeys) vi.stubEnv(key, "");
  installLookup();
});
afterEach(() => { vi.unstubAllEnvs(); setTeamPlugin(null); });

describe("orientation lock behavior before and after type migration", () => {
  it("keeps the exact anchor priority independently of slot insertion order", () => {
    assert.deepEqual(LOCK_ANCHOR_PLATFORMS, ["Polymarket", "OB", "RAY", "PredictFun"]);
    for (let mask = 1; mask < 16; mask++) {
      const selected = LOCK_ANCHOR_PLATFORMS.filter((_, index) => mask & (1 << index));
      const matchs = Object.fromEntries([...selected].reverse().map(platform => [platform, platform]));
      const matches = Object.fromEntries(selected.map(platform => [platform, { [platform]: source(platform) }]));
      assert.deepEqual(pickLockFromAnchors(matchs, matches), { homeGb: "101", awayGb: "202", anchorPlatform: selected[0] });
    }
  });

  it("skips missing, unmapped and same-team anchors before choosing the next platform", () => {
    const matches = { Polymarket: { pm: source("pm", "unknown", "a") }, OB: { ob: source("ob", "h", "h") }, RAY: { ray: source("ray") } };
    assert.equal(pickLockFromAnchors({ IA: "ia" }, matches), null);
    assert.deepEqual(pickLockFromAnchors({ Polymarket: "pm", OB: "ob", RAY: "ray" }, matches), { homeGb: "101", awayGb: "202", anchorPlatform: "RAY" });
  });

  it("preserves indexed/fallback lookup precedence and the returned source reference", () => {
    const indexed = source("other"), fallback = source("wanted"), bucket = { wanted: indexed, secondary: fallback };
    assert.equal(findPlatformMatch({ OB: bucket }, "OB", "wanted"), indexed);
    assert.equal(findPlatformMatch({ OB: [fallback] }, "OB", "wanted"), fallback);
    assert.equal(findPlatformMatch({ OB: { fallback } }, "OB", "wanted"), fallback);
    assert.equal(findPlatformMatch(null, "OB", 0), null);
    assert.equal(findPlatformMatch({ OB: bucket }, "OB", null), null);
    assert.throws(() => findPlatformMatch({ OB: { missing: null } }, "OB", "wanted"), TypeError);
  });

  it("keeps raw ID coercion and the PB game-qualified team IDs", () => {
    assert.deepEqual(teamIdsFromPm("PB", source("PB")), { homeGb: "101", awayGb: "202", homeId: "h@cs2", awayId: "a@cs2", gameCode: "cs2" });
    const result = teamIdsFromPm("OB", { SourceGameID: "3", HomeID: "", home_id: "h", AwayID: null, away_id: "a" });
    assert.equal(result.homeId, "");
    assert.equal(result.homeGb, null);
    assert.equal(result.awayGb, "202");
  });

  it("retains scalar coercion, truthiness and title fallback identity", () => {
    for (const value of [null, undefined, "", "   "]) assert.equal(parseLockedGb(value), null);
    for (const value of [0, -0, false, NaN, Infinity, 42, " 101 ", {}]) assert.equal(parseLockedGb(value), String(value).trim());
    assert.equal(sameTeamPair("101", "202", "202", "101"), true);
    assert.equal(sameTeamPair("101", "202", 101, 202), false);
    assert.equal(sameTeamPair(0, "202", 0, "202"), false);
    assert.equal(titleFromLock("101", "202", "old"), "Alpha vs Beta");
    assert.equal(titleFromLock(null, null, "Saved Home vs Saved Away"), "Saved Home vs Saved Away");
    const fallback = { keep: true };
    assert.equal(titleFromLock(null, null, fallback), fallback);
    assert.equal(titleFromLock(null, null, 0), "");
  });

  it("keeps boolean option precedence and exact sticky environment coercion", () => {
    vi.stubEnv("MATCH_COMPOSER_STICKY_ORIENTATION", " 1 ");
    assert.equal(isStickyOrientationEnabled(), true);
    assert.equal(isStickyOrientationEnabled({ stickyOrientation: false }), false);
    assert.equal(isStickyOrientationEnabled({ stickyOrientation: true, forceReanchorOrientation: true }), true);
    assert.equal(isStickyOrientationEnabled({ forceReanchorOrientation: true }), false);
    vi.stubEnv("MATCH_COMPOSER_STICKY_ORIENTATION", "0");
    vi.stubEnv("MATCH_PROJECTOR_STICKY_ORIENTATION", "1");
    assert.equal(isStickyOrientationEnabled(), false);
    vi.stubEnv("MATCH_COMPOSER_STICKY_ORIENTATION", "");
    assert.equal(isStickyOrientationEnabled(), true);
    for (const value of ["true", "yes", "01", "0"]) {
      vi.stubEnv("MATCH_COMPOSER_STICKY_ORIENTATION", value);
      assert.equal(isStickyOrientationEnabled(), false);
    }
  });

  for (const [label, existing, options, expectedHome, expectedAway, expectedSource] of [
    ["new anchor", undefined, {}, "101", "202", "OB"],
    ["same existing lock", { home_gb_team_id: "101", away_gb_team_id: "202" }, {}, "101", "202", "existing"],
    ["sticky reverse", { HomeGbTeamId: "202", AwayGbTeamId: "101" }, { stickyOrientation: true }, "202", "101", "existing"],
    ["default upgrades reverse", { home_gb_team_id: "202", away_gb_team_id: "101" }, {}, "101", "202", "upgrade:OB"],
    ["force overrides sticky", { home_gb_team_id: "202", away_gb_team_id: "101" }, { stickyOrientation: true, forceReanchorOrientation: true }, "101", "202", "upgrade:OB"],
    ["different pair overrides sticky", { home_gb_team_id: "303", away_gb_team_id: "404" }, { stickyOrientation: true }, "101", "202", "reanchor:OB"],
    ["same-team stored lock ignored", { home_gb_team_id: "101", away_gb_team_id: "101" }, {}, "101", "202", "OB"],
    ["empty snake case masks camel case", { home_gb_team_id: "", away_gb_team_id: "", HomeGbTeamId: "202", AwayGbTeamId: "101" }, { stickyOrientation: true }, "101", "202", "OB"],
  ]) it(label, () => {
    const matches = { OB: { OB: source("OB") } }, slot = { OB: "OB" }, metadata = new Map([["value", new Set([NaN, -0])]]);
    const row = { Matchs: slot, Title: "old", HomeGbTeamId: "dirty", AwayGbTeamId: "dirty", _clearGbLock: true, metadata };
    const beforeMatches = structuredClone(matches), beforeExisting = structuredClone(existing);
    assert.deepEqual(resolveOrientationLock(row, matches, existing, options), { homeGb: expectedHome, awayGb: expectedAway, locked: true, lockSource: expectedSource });
    assert.equal(row.Matchs, slot);
    assert.equal(row.metadata, metadata);
    assert.equal(row.HomeGbTeamId, expectedHome);
    assert.equal(row.AwayGbTeamId, expectedAway);
    assert.equal(row._lockAnchor, expectedSource);
    assert.equal(Object.hasOwn(row, "_clearGbLock"), false);
    assert.equal(row.Title, `${names[expectedHome]} vs ${names[expectedAway]}`);
    assert.deepEqual(matches, beforeMatches);
    assert.deepEqual(existing, beforeExisting);
  });

  for (const key of ["MATCH_COMPOSER_REANCHOR", "MATCH_PROJECTOR_REANCHOR"]) it(`${key} overrides sticky without changing the stored row`, () => {
    vi.stubEnv(key, " 1 ");
    const result = resolveOrientationLock({ Matchs: { OB: "OB" } }, { OB: { OB: source("OB") } }, { home_gb_team_id: "202", away_gb_team_id: "101" }, { stickyOrientation: true });
    assert.equal(result.lockSource, "upgrade:OB");
  });

  it("preserves an existing lock through an anchor source gap", () => {
    const row = { Matchs: { OB: "temporarily-missing" } };
    assert.deepEqual(resolveOrientationLock(row, {}, { home_gb_team_id: "202", away_gb_team_id: "101" }), { homeGb: "202", awayGb: "101", locked: true, lockSource: "existing-gap" });
  });

  it("clears a lock without an anchor slot while preserving undefined fields and metadata", () => {
    const row = { Matchs: { PB: "PB" }, Title: "old", HomeGbTeamId: "101", AwayGbTeamId: "202", metadata: { keep: true } };
    const metadata = row.metadata;
    assert.deepEqual(resolveOrientationLock(row, { PB: { PB: source("PB", "a", "h") } }, { home_gb_team_id: "101", away_gb_team_id: "202" }), { homeGb: null, awayGb: null, locked: false, lockSource: null });
    assert.equal(row.Title, "Beta vs Alpha");
    assert.equal(Object.hasOwn(row, "HomeGbTeamId"), true);
    assert.equal(Object.hasOwn(row, "AwayGbTeamId"), true);
    assert.equal(row.HomeGbTeamId, undefined);
    assert.equal(row.AwayGbTeamId, undefined);
    assert.equal(row._lockAnchor, null);
    assert.equal(row._clearGbLock, true);
    assert.equal(row.metadata, metadata);
  });

  it("compares canonical IDs before falling back to normalized names", () => {
    assert.equal(sideModeAgainstLock("OB", source("OB"), "101", "202"), "aligned");
    assert.equal(sideModeAgainstLock("OB", source("OB", "a", "h"), "101", "202"), "reversed");
    assert.equal(sideModeAgainstLock("OB", source("OB", "x", "y", { Home: "Alpha", Away: "Beta" }), "101", "202"), "ambiguous");
    assert.equal(sideModeAgainstLock("OB", source("OB"), 101, 202), "ambiguous");
    assert.equal(sideModeAgainstLock("OB", null, "101", "202"), "ambiguous");
    setTeamPlugin(null);
    assert.equal(sideModeAgainstLock("OB", source("OB", "unknown", "unknown", { Home: "ALPHA", Away: "Beta" }), "101", "202", { home: "Alpha", away: "Beta" }), "aligned");
    assert.equal(sideModeAgainstLock("OB", source("OB", "unknown", "unknown", { Home: "Beta", Away: "ALPHA" }), "101", "202", { home: "Alpha", away: "Beta" }), "reversed");
    assert.equal(sideModeAgainstLock("OB", source("OB"), "101", "202"), "ambiguous");
  });

  it("propagates lookup failures and preserves the partial mutation before title failure", () => {
    setTeamPlugin({ lookupById() { throw new Error("lookup unavailable"); } });
    assert.throws(() => teamIdsFromPm("OB", source("OB")), /lookup unavailable/);
    const row = { Matchs: { OB: "missing" }, Title: "old", _clearGbLock: true };
    setTeamPlugin({ lookupCanonicalName() { throw new Error("name unavailable"); } });
    assert.throws(() => resolveOrientationLock(row, {}, { home_gb_team_id: "101", away_gb_team_id: "202" }), /name unavailable/);
    assert.equal(row.HomeGbTeamId, "101");
    assert.equal(row.AwayGbTeamId, "202");
    assert.equal(row.Title, "old");
    assert.equal(row._clearGbLock, true);
    assert.equal(Object.hasOwn(row, "_lockAnchor"), false);
  });
});
