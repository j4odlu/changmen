import { describe, expect, it } from "vitest";
import * as policy from "./sport_football_markets.js";

describe("football market policy compatibility", () => {
  it("keeps inclusive window boundaries and invalid start times", () => {
    expect([89, 90, 120, 121, 0, -1, undefined, "bad"].map(t => policy.sportStartInWindow(t, 10, 20, 100)))
      .toEqual([false, true, true, false, true, true, true, true]);
  });
  it("retains raw string addition and subtraction semantics", () => {
    expect(policy.sportStartInWindow(1000, "10", "20", 100)).toBe(true);
    expect(policy.sportStartInWindow(1000, 10, 20, 100)).toBe(false);
  });
  it("crops only arrays while retaining row references and missing times", () => {
    const row = { StartTime: 100 }, input = [row, null, { StartTime: 121 }];
    const result = policy.cropSportMatchListWindow(input, 10, 20, 100);
    expect(result).toEqual([row, null]); expect(result[0]).toBe(row);
    expect(input).toHaveLength(3); expect(policy.cropSportMatchListWindow({}, 10, 20)).toEqual([]);
  });
  it("reads the default clock once and preserves getter errors", () => {
    const original = Date.now, failure = new Error("clock"), calls = [];
    try { Date.now = () => { calls.push("now"); return 100; };
      expect(policy.cropSportMatchListWindow([{ StartTime: 100 }], 10, 20)).toHaveLength(1);
      expect(calls).toEqual(["now"]);
      expect(() => policy.cropSportMatchListWindow([{ get StartTime() { throw failure; } }], 10, 20)).toThrow(failure);
    } finally { Date.now = original; }
  });
  it("keeps IDs and hour buckets numeric without changing nonfinite values", () => {
    expect(policy.encodeSportBetId("100", "11")).toBe(10011);
    expect(policy.encodeSportBetId("bad", -2)).toBe(-2);
    expect(policy.sportHourBucket(3600001)).toBe(1);
    expect(policy.sportHourBucket(-1)).toBe(0);
    expect(policy.sportHourBucket(Infinity)).toBe(Infinity);
  });
  it("keeps aliases, unknown exclusions and inherited lookups", () => {
    expect(policy.mapObFootballTournamentToGame(" 180 ")).toBe("epl");
    expect(policy.mapObFootballTournamentToGame("unknown")).toBe(null);
    expect(policy.mapObFootballTournamentToGame("toString")).toBe(Object.prototype.toString);
    expect(policy.mapPmFootballSportToGame(" COL ")).toBe("uecl");
    expect(policy.mapPmFootballSportToGame("unknown_fb")).toBe(null);
    expect(policy.mapPmFootballSportToGame("constructor")).toBe(Object);
  });
  it("keeps exported catalogs mutable and fetch keys deduplicated", () => {
    const oldLength = policy.FOOTBALL_LEAGUE_CODES.length;
    try { policy.FOOTBALL_LEAGUE_CODES.push("col", "test_league");
      policy.FOOTBALL_PM_SPORT_ALIASES.test_alias = "test_league";
      expect(policy.footballPmSportFetchKeys().filter(x => x === "col")).toHaveLength(1);
      expect(policy.footballPmSportFetchKeys()).toContain("test_alias");
      expect(policy.mapPmFootballSportToGame("test_alias")).toBe("test_league");
      expect(policy.FOOTBALL_FALLBACK_GAMES.size).toBe(0);
    } finally { policy.FOOTBALL_LEAGUE_CODES.length = oldLength; delete policy.FOOTBALL_PM_SPORT_ALIASES.test_alias; }
  });
  it("strips only supported title suffixes and handicap annotations", () => {
    expect(policy.baseFootballEventTitle(" A (-1.5) vs B (+1.5) - More Markets ")).toBe("A vs B");
    expect(policy.baseFootballEventTitle("A vs B - Unknown")).toBe("A vs B - Unknown");
    expect(policy.stripFootballHandicapSuffix("A (-1.5) text")).toBe("A (-1.5) text");
    expect(policy.stripFootballHandicapSuffix("A (+1.5)")).toBe("A");
  });
  it("recognizes siblings without classifying one-sided handicaps", () => {
    expect(policy.isFootballSiblingEventTitle("A (-1.5) vs B (+1.5)")).toBe(true);
    expect(policy.isFootballSiblingEventTitle("A (-1.5) vs B")).toBe(false);
    expect(policy.isFootballSiblingEventTitle("A vs B - Team Totals")).toBe(true);
  });
  it("rejects outcome labels while retaining repeated vs team text", () => {
    expect(policy.parseFootballTitleTeams(" A vs. B vs C ")).toEqual({ home: "A", away: "B vs C" });
    for (const title of ["大 vs 小", "Over vs Team", "Team", " vs B", "A vs "]) expect(policy.parseFootballTitleTeams(title)).toBe(null);
    expect(policy.isFootballTotalsMarketCode("HT_TOTALS")).toBe(true);
    expect(policy.isFootballTotalsMarketCode("ob:totals")).toBe(false);
  });
  it("keeps valid matches by identity and repairs only a shallow copy", () => {
    const valid = { Title: "A vs B" }, bets = [{ HomeName: " A ", AwayName: "B", MarketCode: "moneyline" }];
    const broken = { Title: "大 vs 小", Bets: bets }, result = policy.sanitizeFootballMatchList([valid, broken]);
    expect(result[0]).toBe(valid); expect(result[1]).not.toBe(broken);
    expect(result[1].Title).toBe(" A  vs B"); expect(result[1].Bets).toBe(bets); expect(broken.Title).toBe("大 vs 小");
  });
  it("ignores primitive shells, totals and outcome-only repair candidates", () => {
    expect(policy.sanitizeFootballMatchList([null, 1, "bad", { Title: "大 vs 小", Bets: [null,
      { HomeName: "A", AwayName: "B", MarketCode: "ht_totals" }, { HomeName: "Over", AwayName: "Under" }] }])).toEqual([]);
  });
  it("does not add validation that suppresses original malformed-container errors", () => {
    expect(() => policy.sanitizeFootballMatchList({})).toThrow(TypeError);
    expect(() => policy.sanitizeFootballMatchList([{ Title: "bad", Bets: {} }])).toThrow(TypeError);
    expect(() => policy.selectFootballDisplayBets([null])).toThrow(TypeError);
    expect(() => policy.pickMainSpreadLine({})).toThrow(TypeError);
  });
  it("retains line coercions before substring extraction", () => {
    expect([null, "", false, [], "  ", "A (-1.5)", "bad", Infinity].map(policy.parseMarketLine))
      .toEqual([null, null, 0, 0, 0, -1.5, null, null]);
  });
  it("prioritizes O/U and over/under before parentheses or other digits", () => {
    expect(policy.parseLineFromTitle("2026 A (-1.5) O/U 2.5")).toBe(2.5);
    expect(policy.parseLineFromTitle("2026 A (+1.5)")).toBe(1.5);
    expect(policy.parseLineFromTitle("Under 3.5 (1.5)")).toBe(3.5);
    expect(policy.parseLineFromTitle("Final 2026")).toBe(2026);
  });
  it("keeps display/key differences for null, empty and invalid lines", () => {
    expect(policy.marketBetKey("TOTALS", null)).toBe("totals|");
    expect(policy.displayBetName("TOTALS", null)).toBe("大小 0");
    expect(policy.marketBetKey("spreads", "")).toBe("spreads|0");
    expect(policy.displayBetName("HT_SPREADS", 1.5)).toBe("半场让球 +1.5");
    expect(policy.displayBetName("ht_totals", "bad")).toBe("半场大小球");
    expect(policy.marketBetKey("moneyline", 9)).toBe("moneyline|");
  });
  it("retains preferred spread sign, total priorities and sorted fallback", () => {
    const input = [2.5, -2.5, 1.5, -1.5, "bad"];
    expect(policy.pickMainSpreadLine(input)).toBe(-1.5); expect(input).toEqual([2.5, -2.5, 1.5, -1.5, "bad"]);
    expect(policy.pickMainSpreadLine([0.5, -0.5])).toBe(-0.5);
    expect(policy.pickMainTotalLine([0.5, 3.5, 2.5])).toBe(2.5);
    expect(policy.pickMainTotalLine(["bad", Infinity])).toBe(null);
  });
  it("orders all full/half lines, retaining row identity and original input order", () => {
    const input = [{ MarketCode: "ht_totals", Line: 2 }, { MarketCode: "spreads", Line: 1 },
      { MarketCode: "totals", Line: 3 }, { MarketCode: "moneyline" }, { MarketCode: "ht_moneyline" },
      { MarketCode: "spreads", Line: -1 }, { MarketCode: "totals", Line: 2 }, { MarketCode: "ht_spreads", Line: -0.5 }];
    const saved = [...input], result = policy.selectFootballDisplayBets(input);
    expect(result.map(row => input.indexOf(row))).toEqual([3, 5, 1, 6, 2, 4, 7, 0]); expect(input).toEqual(saved);
  });
  it("retains moneyline case folding, exact line-code case and legacy fallback", () => {
    const legacy = { Map: "0" }, money = { MarketCode: "MONEYLINE" }, ignored = { MarketCode: "SPREADS", Line: 1 };
    expect(policy.selectFootballDisplayBets([legacy, money, ignored])).toEqual([money]);
    expect(policy.selectFootballDisplayBets([legacy, ignored])).toEqual([legacy]);
    expect(policy.selectFootballDisplayBets([{ Name: "MoneyLine" }, legacy])[0].Name).toBe("MoneyLine");
  });
  it("deduplicates OB extras by identity while retaining duplicate standard lines", () => {
    const extra = { MarketCode: "ob:114" }, spread = { MarketCode: "spreads", Line: 1 };
    const twin = { ...extra };
    expect(policy.selectFootballDisplayBets([extra, spread, spread, extra, twin])).toEqual([spread, spread, extra, twin]);
    expect(policy.selectFootballDisplayBets({})).toEqual([]);
  });
  it("preserves raw flip truthiness and negative zero", () => {
    expect(policy.orientSpreadLine("1.5", "false")).toBe(-1.5);
    expect(Object.is(policy.orientSpreadLine(0, true), -0)).toBe(true);
    expect(policy.orientSpreadLine(null, true)).toBe(null);
    expect(policy.orientSpreadLine(Infinity, false)).toBe(null);
  });
  it("keeps competition precedence and avoids broad UEFA or Unicode chi matches", () => {
    expect(policy.resolveFootballLeagueFromText("UEFA Conference League 欧洲联赛")).toBe("uecl");
    expect(policy.resolveFootballLeagueFromText("Chişinău")).toBe(null);
    expect(policy.resolveFootballLeagueFromText("UEFA friendly")).toBe(null);
    expect(policy.resolveFootballLeagueFromText("copaam")).toBe("copa");
    expect(policy.resolveFootballLeagueFromText("unknown_fb")).toBe(null);
    expect(policy.resolveFootballLeagueFromText("中国超级联赛")).toBe("chi");
  });
});
