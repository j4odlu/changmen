import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  applyLiveShape, filterMultiPlatform, preserveInitialOddsFromSources,
  refreshBetNames, sortBets, stripOrphanPlatforms, trimMapZeroLive,
} from "../compose/shape/live_shape.ts";

describe("live shape mutation contract", () => {
  it("preserves maximum initial odds before dropping any venue", () => {
    const ob = { HomeOdds: "1.9", AwayOdds: 2 }, ray = { HomeOdds: 4, AwayOdds: 5 };
    const sources = { RAY: ray, OB: ob, Limitless: ob, PredictFun: ob, Polymarket: ob };
    const bet = { Map: 0, Sources: sources }, bets = [bet], rows = [{ Round: "1", Bets: bets }];
    assert.equal(trimMapZeroLive(rows), undefined);
    assert.equal(rows[0].Bets, bets);
    assert.equal(bets[0], bet);
    assert.notEqual(bet.Sources, sources);
    assert.deepEqual(Object.keys(bet.Sources), ["OB", "Polymarket", "PredictFun", "Limitless"]);
    assert.equal(bet.Sources.OB, ob);
    assert.equal(bet.Sources.Polymarket, ob);
    assert.equal(sources.RAY, ray);
    assert.equal(bet.InitialHomeOdds, 4);
    assert.equal(bet.InitialAwayOdds, 5);
  });

  it("only trims the first numerically-zero map and keeps pregame sources intact", () => {
    const first = { Map: "invalid", Sources: { RAY: { HomeOdds: 2 } } };
    const second = { Map: 0, Sources: { RAY: { HomeOdds: 9 } } };
    const originalSecond = second.Sources;
    trimMapZeroLive([{ Round: 2, Bets: [first, second] }]);
    assert.deepEqual(first.Sources, {});
    assert.equal(first.InitialHomeOdds, 2);
    assert.equal(second.Sources, originalSecond);
    assert.equal(Object.hasOwn(second, "InitialHomeOdds"), false);
    for (const Round of [0, "0", -1, "invalid", null, undefined]) {
      const Sources = { RAY: { HomeOdds: 3 } }, bet = { Map: 0, Sources };
      trimMapZeroLive([{ Round, Bets: [bet] }]);
      assert.equal(bet.Sources, Sources);
      assert.equal(Object.hasOwn(bet, "InitialHomeOdds"), false);
    }
  });

  it("retains existing coercion and field presence for initial odds", () => {
    const bet = { InitialHomeOdds: "2.5", InitialAwayOdds: "invalid", Sources: { empty: null, negative: { HomeOdds: -5, AwayOdds: 0 } } };
    assert.equal(preserveInitialOddsFromSources(bet), undefined);
    assert.equal(bet.InitialHomeOdds, 2.5);
    assert.equal(bet.InitialAwayOdds, "invalid");
    const empty = {};
    preserveInitialOddsFromSources(empty);
    assert.equal(Object.hasOwn(empty, "InitialHomeOdds"), false);
    const unlimited = { Sources: { OB: { HomeOdds: Infinity, AwayOdds: "3.2" } } };
    preserveInitialOddsFromSources(unlimited);
    assert.equal(unlimited.InitialHomeOdds, Infinity);
    assert.equal(unlimited.InitialAwayOdds, 3.2);
    for (const value of [null, undefined, false, 0, ""]) assert.equal(preserveInitialOddsFromSources(value), undefined);
  });

  it("replaces an absent full-match source bag only during live trimming", () => {
    const bet = { Map: 0, Sources: null };
    trimMapZeroLive([{ Round: Infinity, Bets: [bet] }]);
    assert.deepEqual(bet.Sources, {});
    assert.equal(Object.hasOwn(bet, "InitialHomeOdds"), false);
  });

  it("deletes orphan slots in place and rebuilds bet/reverse arrays without cloning retained rows", () => {
    const valid = { SourceMatchID: "ob" }, source = { HomeOdds: 2 }, gone = { HomeOdds: 3 };
    const Matchs = { OB: "ob", RAY: "gone" }, Sources = { OB: source, RAY: gone };
    const kept = { Map: 1, Sources }, dropped = { Map: 2, Sources: {} };
    const Bets = [kept, dropped], Reverse = ["RAY", "OB", "OB", 0];
    const row = { Matchs, Bets, Reverse, Round: 0 }, matches = { OB: { otherKey: valid } };
    const originalMatches = structuredClone(matches);
    stripOrphanPlatforms([row], matches);
    assert.equal(row.Matchs, Matchs);
    assert.deepEqual(Matchs, { OB: "ob" });
    assert.equal(kept.Sources, Sources);
    assert.deepEqual(Sources, { OB: source });
    assert.notEqual(row.Bets, Bets);
    assert.deepEqual(row.Bets, [kept]);
    assert.equal(row.Bets[0], kept);
    assert.deepEqual(Bets, [kept, dropped]);
    assert.notEqual(row.Reverse, Reverse);
    assert.deepEqual(row.Reverse, ["OB", "OB"]);
    assert.deepEqual(matches, originalMatches);
  });

  it("keeps the existing distinction between numeric and string zero source IDs", () => {
    for (const id of [0, "0"]) {
      const row = { Matchs: { OB: id }, Bets: [{ Map: 1, Sources: { OB: {} } }] };
      stripOrphanPlatforms([row], { OB: { zero: { SourceMatchID: 0 } } });
      assert.equal(row.Matchs.OB, id);
      assert.equal(row.Bets.length, id === 0 ? 0 : 1);
    }
  });

  it("retains source keys with nullish values when their platform is still linked", () => {
    const row = { Matchs: { OB: "ob" }, Reverse: ["OB"], Bets: [{ Map: 2, Sources: { OB: undefined } }] };
    stripOrphanPlatforms([row], { OB: { ob: { SourceMatchID: "ob" } } });
    assert.equal(row.Bets.length, 1);
    assert.equal(Object.hasOwn(row.Bets[0].Sources, "OB"), true);
    assert.deepEqual(row.Reverse, ["OB"]);
  });

  for (const [Round, Map, home, away, retained] of [
    [1, 0, 2, 0, true], ["1", "0", 0, "2", true], [0, 0, 2, 3, false],
    [1, 1, 2, 3, false], [1, 0, 0, 0, false], [1, "invalid", "2", 0, true],
  ]) it(`empty-source shell Round=${Round} Map=${Map} initial=${home}/${away}`, () => {
    const bet = { Map, Sources: {}, InitialHomeOdds: home, InitialAwayOdds: away }, row = { Round, Bets: [bet] };
    stripOrphanPlatforms([row], {});
    assert.equal(row.Bets.length, retained ? 1 : 0);
    if (retained) assert.equal(row.Bets[0], bet);
  });

  it("removes orphan slots before skipping an absent/non-array bet collection", () => {
    for (const Bets of [undefined, null, "legacy"]) {
      const Reverse = ["OB"], row = { Matchs: { OB: "gone" }, Bets, Reverse };
      stripOrphanPlatforms([row], {});
      assert.deepEqual(row.Matchs, {});
      assert.equal(row.Bets, Bets);
      assert.equal(row.Reverse, Reverse);
    }
  });

  it("preserves the mutation completed before a malformed bet throws", () => {
    const Sources = { OB: {} }, bet = { Sources }, Bets = [bet, null], Reverse = ["OB"];
    const row = { Matchs: { OB: "gone" }, Bets, Reverse };
    assert.throws(() => stripOrphanPlatforms([row], {}), TypeError);
    assert.deepEqual(row.Matchs, {});
    assert.deepEqual(Sources, {});
    assert.equal(row.Bets, Bets);
    assert.equal(row.Reverse, Reverse);
    const first = { Map: 0, Sources: { RAY: { HomeOdds: 4 } } };
    assert.throws(() => trimMapZeroLive([{ Round: 1, Bets: [first] }, null]), TypeError);
    assert.equal(first.InitialHomeOdds, 4);
    assert.deepEqual(first.Sources, {});
  });

  it("refreshes valid team names, retains truthy bet names and preserves ID coercion", () => {
    const keep = { custom: true };
    const Bets = [{ Map: 0, Name: "" }, { Map: "2", Name: false }, { Map: 1, Name: keep }];
    refreshBetNames([{ ID: "", Title: "Alpha vs Beta", Bets }]);
    assert.equal(Bets[0].Name, "全场-获胜");
    assert.equal(Bets[1].Name, "[地图2]-单局-获胜");
    assert.equal(Bets[2].Name, keep);
    for (const bet of Bets) {
      assert.equal(bet.HomeName, "Alpha");
      assert.equal(bet.AwayName, "Beta");
      assert.equal(bet.MatchID, 0);
    }
    const stale = { HomeName: "old home", AwayName: "old away", MatchID: 17 };
    refreshBetNames([{ ID: null, Title: "invalid", Bets: [stale] }]);
    assert.equal(stale.HomeName, "old home");
    assert.equal(stale.AwayName, "old away");
    assert.equal(stale.MatchID, 17);
    refreshBetNames([{ ID: "invalid", Bets: [stale] }]);
    assert.equal(Number.isNaN(stale.MatchID), true);
  });

  it("sorts the existing bet array stably using the original numeric map coercion", () => {
    const Bets = [{ Map: 2, marker: "two" }, { Map: undefined, marker: "missing" }, { Map: "invalid", marker: "invalid" }, { Map: -1, marker: "negative" }, { Map: "0", marker: "zero" }, { Map: Infinity, marker: "infinity" }];
    const rows = [{ Bets }];
    sortBets(rows);
    assert.equal(rows[0].Bets, Bets);
    assert.deepEqual(Bets.map(bet => bet.marker), ["negative", "missing", "invalid", "zero", "two", "infinity"]);
  });

  it("keeps numeric minimum coercion and the live single-platform exception", () => {
    const zero = { Matchs: {}, Round: 2 }, single = { Matchs: { OB: "ob" }, Round: 0 };
    const live = { Matchs: { OB: "ob" }, Round: "1" }, pair = { Matchs: { OB: "ob", RAY: "ray" } };
    const rows = [null, zero, single, live, pair, undefined];
    assert.deepEqual(filterMultiPlatform(rows), [live, pair]);
    for (const min of [0, "", NaN, "invalid"]) assert.deepEqual(filterMultiPlatform(rows, min), [live, pair]);
    assert.deepEqual(filterMultiPlatform(rows, -1), [single, live, pair]);
    assert.deepEqual(filterMultiPlatform(rows, Infinity), [live]);
    assert.deepEqual(rows, [null, zero, single, live, pair, undefined]);
  });

  it("applies trim, orphan cleanup, names and sorting in the original order", () => {
    const source = { HomeOdds: 4, AwayOdds: 5 }, bet = { Map: 0, Sources: { RAY: source } };
    const row = { ID: 17, Round: 1, Title: "Alpha vs Beta", Matchs: { RAY: "gone" }, Bets: [{ Map: 2, Sources: {} }, bet], Reverse: ["RAY"] };
    const rows = [row];
    assert.equal(applyLiveShape(rows, { matches: {} }), rows);
    assert.equal(rows[0], row);
    assert.equal(row.Bets.length, 1);
    assert.equal(row.Bets[0], bet);
    assert.equal(bet.InitialHomeOdds, 4);
    assert.equal(bet.InitialAwayOdds, 5);
    assert.equal(bet.HomeName, "Alpha");
    assert.equal(bet.MatchID, 17);
    assert.deepEqual(row.Matchs, {});
    assert.deepEqual(row.Reverse, []);
    assert.deepEqual(filterMultiPlatform(rows), []);
  });

  it("keeps nullish outer inputs and does not add row guards", () => {
    assert.equal(applyLiveShape(null), null);
    assert.equal(applyLiveShape(undefined), undefined);
    assert.deepEqual(filterMultiPlatform(null), []);
    assert.throws(() => applyLiveShape([null]), TypeError);
  });
});
