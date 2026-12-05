import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";
vi.mock("@changmen/db", () => ({ DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000 }));
import {
  normalizeOverrideMode, applyOverride, betHasOdds, resolveRawSourceForMap,
  projectPlatformSource, projectClientMatchSides, projectList,
} from "../compose/sides/project_sources.ts";
import { GB_NIP, GB_K27, installPlugin, pmOb, pmPm, pmRayFlipped, pmPb, makeBets, rawOb, rawPm, rawRayFlipped } from "./fixtures.mjs";

beforeEach(() => {
  installPlugin();
  for (const name of ["MATCH_COMPOSER_STICKY_ORIENTATION", "MATCH_PROJECTOR_STICKY_ORIENTATION", "MATCH_COMPOSER_REANCHOR", "MATCH_PROJECTOR_REANCHOR", "COMPOSER_PB_ROTNUM_COLLAPSE"]) vi.stubEnv(name, "");
});
afterEach(() => { vi.unstubAllEnvs(); setTeamPlugin(null); });

function context() {
  return {
    matches: { OB: { ob1: pmOb }, Polymarket: { pm1: pmPm }, RAY: { ray1: pmRayFlipped } },
    bets: makeBets({ OB: { 0: rawOb }, Polymarket: { 0: rawPm }, RAY: { 0: rawRayFlipped } }),
  };
}

describe("projection behavior preserved during TS migration", () => {
  it("normalizes nested modes and preserves asymmetric override precedence", () => {
    assert.equal(normalizeOverrideMode({ mode: { mode: " force_reversed " } }), "force_reversed");
    for (const input of [null, undefined, "", "force_aligned!", { mode: 0 }, []]) assert.equal(normalizeOverrideMode(input), undefined);
    assert.equal(applyOverride("reversed", "force_aligned"), "reversed");
    assert.equal(applyOverride("ambiguous", "force_aligned"), "ambiguous");
    assert.equal(applyOverride("aligned", "force_reversed"), "reversed");
    assert.equal(applyOverride("ambiguous", "force_reversed"), "reversed");
  });

  it("uses option IDs, including numeric zero, rather than prices to decide availability", () => {
    assert.equal(betHasOdds({ HomeID: 0, HomeOdds: 0 }), true);
    assert.equal(betHasOdds({ AwayID: " a ", HomeOdds: NaN }), true);
    assert.equal(betHasOdds({ HomeID: " ", AwayID: "", HomeOdds: 2, AwayOdds: 3 }), false);
    assert.equal(betHasOdds(null), false);
  });

  it("swaps exactly once and preserves bet, line, market IDs and extra metadata", () => {
    const metadata = {}, raw = { ...rawRayFlipped, HomeMarketID: "hm", AwayMarketID: "am", LineID: 123, metadata };
    const before = structuredClone(raw);
    const result = projectPlatformSource({ platform: "RAY", pm: pmRayFlipped, raw, homeGb: GB_NIP, awayGb: GB_K27, overrideMode: "force_aligned" });
    assert.equal(result.mode, "reversed"); assert.equal(result.inReverse, true);
    assert.deepEqual([result.source.HomeID, result.source.AwayID, result.source.HomeOdds, result.source.AwayOdds, result.source.HomeMarketID, result.source.AwayMarketID], [raw.AwayID, raw.HomeID, raw.AwayOdds, raw.HomeOdds, "am", "hm"]);
    assert.equal(result.source.BetID, raw.BetID); assert.equal(result.source.LineID, 123);
    assert.notEqual(result.source, raw); assert.equal(result.source.metadata, metadata);
    assert.deepEqual(raw, before);
  });

  it("retains omission reasons for missing locks, one-sided IDs and ambiguity", () => {
    const base = { platform: "OB", pm: pmOb, raw: rawOb, homeGb: GB_NIP, awayGb: GB_K27 };
    assert.equal(projectPlatformSource({ ...base, homeGb: null }).omitReason, "no_raw_or_lock");
    assert.equal(projectPlatformSource({ ...base, raw: { ...rawOb, AwayID: "" } }).omitReason, "missing_ids");
    const ambiguous = { ...base, pm: { Home: "Other", Away: "Teams" }, overrideMode: "force_aligned" };
    assert.equal(projectPlatformSource(ambiguous).omitReason, "ambiguous_ignore_force_aligned");
    assert.equal(projectPlatformSource({ ...ambiguous, overrideMode: "force_reversed" }).source.HomeID, rawOb.AwayID);
  });

  it("retains name fallback when the team plugin is absent", () => {
    setTeamPlugin(null);
    const result = projectPlatformSource({ platform: "RAY", pm: { Home: "Beta", Away: "Alpha" }, raw: rawOb, homeGb: "h", awayGb: "a", lockNames: { home: "Alpha", away: "Beta" } });
    assert.equal(result.mode, "reversed");
    assert.equal(result.source.HomeID, rawOb.AwayID);
  });

  it("keeps PB primary precedence and sibling-specific IDs and line IDs", () => {
    const row = { Matchs: { PB: "p" }, _pbSiblingSourceMatchIds: ["s"] };
    const matches = { PB: { p: { ...pmPb, SourceMatchID: "p" }, s: { ...pmPb, SourceMatchID: "s" } } };
    const saved = (id, map) => ({ Map: map, SourceBetID: id + ":bet", SourceHomeID: id + ":h", SourceAwayID: id + ":a", HomeOdds: 1.8, AwayOdds: 2.1, LineID: 42 });
    const bets = { "PB:p": [saved("p", 0)], "PB:s": [saved("s", 2)] };
    const args = { platform: "PB", primarySourceMatchId: "p", mapNum: 2, bets, matches, row };
    const result = resolveRawSourceForMap(args);
    assert.equal(result.sourceMatchId, "s"); assert.equal(result.pm, matches.PB.s);
    assert.deepEqual([result.raw.BetID, result.raw.HomeID, result.raw.LineID], ["s:bet", "s:h", 42]);
    assert.equal(row.Matchs.PB, "p");
    bets["PB:p"].push(saved("p", 2));
    assert.equal(resolveRawSourceForMap(args).sourceMatchId, "p");
    bets["PB:p"].pop(); vi.stubEnv("COMPOSER_PB_ROTNUM_COLLAPSE", "0");
    assert.equal(resolveRawSourceForMap(args).raw, null);
  });

  it("reuses the last duplicate shell per numeric map and respects cached period order", () => {
    const first = { Map: 0, metadata: "first" }, last = { Map: "0", metadata: "last", Sources: { stale: {} } }, map3 = { Map: 3 };
    const row = { ID: 1, Matchs: { OB: "ob1" }, _periods: [3, 0, 0], _deciderMap: 0, Bets: [first, map3, last] }, oldBets = row.Bets;
    const result = projectClientMatchSides(row, context());
    assert.equal(result.locked, true);
    assert.notEqual(row.Bets, oldBets);
    assert.equal(row.Bets[0], map3); assert.equal(row.Bets[1], last); assert.equal(row.Bets[2], last);
    assert.equal(row.Bets[1].Sources.stale, undefined); assert.equal(first.metadata, "first");
    assert.equal(Object.hasOwn(first, "Sources"), false);
  });

  it("honors an empty cached period list without deriving new shells", () => {
    const row = { Matchs: { OB: "ob1" }, _periods: [], Round: 3, Bets: [{ Map: 0 }] };
    assert.equal(projectClientMatchSides(row, context()).locked, true);
    assert.deepEqual(row.Bets, []);
  });

  it("copies Map0 only to the decider without a second swap and removes copied PM from Map0", () => {
    const row = { ID: 1, Matchs: { OB: "ob1", RAY: "ray1", Polymarket: "pm1" }, Round: 3, Bets: [] };
    const result = projectClientMatchSides(row, context());
    assert.equal(result.locked, true);
    const zero = row.Bets.find(b => b.Map === 0), decider = row.Bets.find(b => b.Map === 3);
    assert.equal(zero.Sources.Polymarket, undefined);
    assert.equal(decider.Sources.Polymarket.BetID, rawPm.BetID);
    assert.equal(decider.Sources.RAY.HomeID, rawRayFlipped.AwayID);
    assert.equal(zero.Sources.RAY.HomeID, decider.Sources.RAY.HomeID);
    assert.notEqual(zero.Sources.RAY, decider.Sources.RAY);
    assert.deepEqual(row.Reverse, ["RAY"]); assert.equal(result.reverse, row.Reverse);
  });

  it("keeps a native PM decider and Map0 when no fallback copy was needed", () => {
    const ctx = context();
    ctx.bets["Polymarket:pm1"].push({ ...ctx.bets["Polymarket:pm1"][0], Map: 3, SourceBetID: "native3", SourceHomeID: "native:h", SourceAwayID: "native:a" });
    const row = { Matchs: { OB: "ob1", Polymarket: "pm1" }, Round: 3 };
    projectClientMatchSides(row, ctx);
    assert.equal(row.Bets.find(b => b.Map === 0).Sources.Polymarket.BetID, rawPm.BetID);
    assert.equal(row.Bets.find(b => b.Map === 3).Sources.Polymarket.BetID, "native3");
  });

  it("clears stale sources/reverse and deletes ambiguity when unlocked", () => {
    const bet = { Map: 0, Sources: { OB: rawOb }, metadata: {} };
    const row = { _periods: [0], Bets: [bet], Reverse: ["OB"], SideAlignAmbiguous: ["OB"], HomeGbTeamId: "dirty" };
    const result = projectClientMatchSides(row);
    assert.equal(result.locked, false); assert.equal(row.Bets[0], bet);
    assert.deepEqual(bet.Sources, {}); assert.deepEqual(row.Reverse, []);
    assert.notEqual(result.reverse, row.Reverse);
    assert.equal(Object.hasOwn(row, "SideAlignAmbiguous"), false);
  });

  it("uses the last existing row for a numeric ID and records upgrade/omit statistics", () => {
    const row = { ID: "01", Matchs: { OB: "ob1", absent: "x" } };
    const ctx = { ...context(), existingClientRows: [
      { id: 1, home_gb_team_id: GB_NIP, away_gb_team_id: GB_K27 },
      { ID: "1", home_gb_team_id: GB_K27, away_gb_team_id: GB_NIP },
    ], stickyOrientation: false };
    const stats = projectList([row, {}], ctx);
    assert.deepEqual(stats, { locked: 1, unlocked: 1, omitEvents: 1, reanchored: 1 });
    assert.equal(row._lockSource, "upgrade:OB");
    assert.deepEqual(row._omitEvents, [{ platform: "absent", map: 0, reason: "no_pm" }]);
    assert.throws(() => projectList([]), TypeError);
  });

  it("retains exceptions and partial row writes when an existing shell is frozen", () => {
    const bet = Object.freeze({ Map: 0, Sources: {} }), row = { Matchs: { OB: "ob1" }, _periods: [0], Bets: [bet] }, previous = row.Bets;
    assert.throws(() => projectClientMatchSides(row, context()), TypeError);
    assert.notEqual(row.Bets, previous); assert.equal(row.Bets[0], bet);
    assert.equal(row.HomeGbTeamId, GB_NIP); assert.equal(row._lockAnchor, "OB");
  });
});
