import { expect, it } from "vitest";
import * as index from "./filter_market_index_by_matches.js";
import * as kv from "./user_kv.js";
import { emptyPage, monthReport } from "./stubs.js";

it("KV keys retain exact comparisons without coercing case or boxed strings", () => {
  expect(kv.isArrayKey("ACCOUNT")).toBe(true);
  expect(kv.isArrayKey("account")).toBe(false);
  expect(kv.isArrayKey(new String("ACCOUNT"))).toBe(false);
  expect(kv.isObjectKey("USERCONFIG")).toBe(true);
  expect(kv.isObjectKey(null)).toBe(false);
});
it("KV key registries remain mutable shared sets", () => {
  const key = {};
  try {
    kv.ARRAY_KEYS.add(key); expect(kv.isArrayKey(key)).toBe(true);
    kv.OBJECT_KEYS.add("test-key"); expect(kv.isObjectKey("test-key")).toBe(true);
  } finally { kv.ARRAY_KEYS.delete(key); kv.OBJECT_KEYS.delete("test-key"); }
});
it("missing KV values return independent empty arrays and object envelopes", () => {
  const a = kv.emptyDirectValue("ACCOUNT"), b = kv.emptyDirectValue("ACCOUNT");
  expect(a).toEqual([]); expect(a).not.toBe(b);
  expect(kv.emptyDirectValue("USERCONFIG")).toEqual({ success: 1, msg: "ok" });
  expect(kv.emptyDirectValue("unknown")).toBeNull();
});
it("object envelopes preserve payload override order, symbols and nested references", () => {
  const symbol = Symbol("raw"), nested = {}, input = { success: 0, msg: null, nested, [symbol]: 7 };
  const output = kv.wrapObjectDirect(input);
  expect(output).toEqual(input); expect(output).not.toBe(input);
  expect(output.nested).toBe(nested); expect(output[symbol]).toBe(7);
});
it("non-object KV values and arrays retain their identity", () => {
  for (const value of [null, undefined, false, 0, "raw", [], () => 1]) expect(kv.wrapObjectDirect(value)).toBe(value);
});
it("object spread retains only enumerable own fields and propagates getter failures", () => {
  const inherited = Object.create({ secret: 1 }); inherited.raw = 2;
  expect(kv.wrapObjectDirect(inherited)).toEqual({ success: 1, msg: "ok", raw: 2 });
  const error = Error("getter");
  expect(() => kv.wrapObjectDirect({ get raw() { throw error; } })).toThrow(error);
});
it("empty pages have independent mutable lists and the existing pagination defaults", () => {
  const a = emptyPage(), b = emptyPage(); a.list.push(7);
  expect(a).toEqual({ list: [7], total: 0, pageIndex: 1, pageSize: 20 });
  expect(b.list).toEqual([]);
});
it("monthly empty reports preserve leap-year day counts, ISO dates and zero totals", () => {
  const report = monthReport("2024-02");
  expect(report.month).toBe("2024-02"); expect(report.list).toHaveLength(29);
  expect(report.list[0].Date).toBe(new Date(2024, 1, 1).toISOString());
  expect(report.list[28].Date).toBe(new Date(2024, 1, 29).toISOString());
  expect(report.total).toEqual({ Profit: 0, OrderCount: 0, BetMoney: 0, Rate: 0, Hacked: 0, RealProfit: 0, Deposit: 0, Withdraw: 0, Wallet: 0 });
  expect(report.list[0]).not.toBe(report.list[1]);
});
it("invalid string months retain empty-list behavior and truthy non-string months retain their errors", () => {
  expect(monthReport("broken").list).toEqual([]);
  expect(monthReport("2024-00").list).toHaveLength(31);
  expect(() => monthReport(2024)).toThrow(TypeError);
});
it("source IDs retain the uppercase nullish precedence, whitespace and primitive coercions", () => {
  const matches = [
    { Matchs: { PM: "" }, matchs: { PM: "ignored" } },
    { Matchs: { PM: null }, matchs: { PM: "fallback" } },
    { Matchs: { PM: 0 } }, { Matchs: { PM: false } }, { Matchs: { PM: " x " } }, null,
  ];
  expect([...index.collectMatchedSourceIds(matches, "PM")]).toEqual(["fallback", "0", "false", " x "]);
});
it("empty or false providers and non-array matches retain empty source ID sets", () => {
  expect([...index.collectMatchedSourceIds([{ Matchs: { 0: "id" } }], 0)]).toEqual([]);
  expect([...index.collectMatchedSourceIds({}, "Polymarket")]).toEqual([]);
});
it("build timestamps retain nullish precedence and accept only positive finite maxima", () => {
  expect(index.maxClientMatchBuiltAt([{ built_at: 0, builtAt: 99 }, { built_at: "2" }, { builtAt: 3 }, { built_at: Infinity }, null])).toBe(3);
  expect(index.maxClientMatchBuiltAt([{ built_at: -1 }])).toBe(0);
});
it("ID stamps retain order independence and duplicate sensitivity", () => {
  expect(index.matchedIdSetStamp(["b", "a"])).toBe(index.matchedIdSetStamp(["a", "b"]));
  expect(index.matchedIdSetStamp(["a", "a"])).not.toBe(index.matchedIdSetStamp(["a"]));
  expect(index.matchedIdSetStamp(new Set())).toBeGreaterThan(0);
});
it("index versions retain integer stamps, source build maxima and non-finite disk behavior", () => {
  const ids = new Set(["a"]), stamp = index.matchedIdSetStamp(ids);
  expect(index.resolveFilteredIndexUpdatedAt(10, [{ builtAt: 20 }], ids)).toBe(20 + stamp);
  expect(index.resolveFilteredIndexUpdatedAt(Infinity, [], ids)).toBe(Infinity);
  expect(index.resolveFilteredIndexUpdatedAt(-1, [], null)).toBe(index.matchedIdSetStamp([]));
});
it("non-object indexes pass through unchanged and missing indexes become null", () => {
  for (const value of [false, 0, "raw", () => 1]) expect(index.filterMarketIndexByClientMatches("Polymarket", value)).toBe(value);
  expect(index.filterMarketIndexByClientMatches("Polymarket", undefined)).toBeNull();
});
it("unrecognized providers return the original index after existing input reads", () => {
  const source = { updatedAt: 1, entries: [] };
  expect(index.filterMarketIndexByClientMatches("other", source, [])).toBe(source);
  const error = Error("entries getter");
  expect(() => index.filterMarketIndexByClientMatches("other", { get entries() { throw error; } })).toThrow(error);
});
it("SXBet filters by source ID or event slug and deduplicates hashes in encounter order", () => {
  const first = { sourceMatchId: " a ", marketHash: "h1" }, second = { eventSlug: "slug", marketHash: "h1" }, third = { sourceMatchId: "a", marketHash: "h2" };
  const output = index.filterMarketIndexByClientMatches("SXBet", { updatedAt: 1, marketHashes: ["ignored"], extra: 1, entries: [first, second, third, { sourceMatchId: "unmatched", marketHash: "h3" }] }, [{ Matchs: { SXBet: "a" } }, { Matchs: { SXBet: "slug" } }]);
  expect(output.marketHashes).toEqual(["h1", "h2"]); expect(output.entries).toEqual([first, second, third]);
  expect(output.entries[0]).toBe(first); expect(output).not.toHaveProperty("extra");
});
it("PredictFun retains the home, away, standalone market ID order and truthiness rules", () => {
  const output = index.filterMarketIndexByClientMatches("PredictFun", { entries: [{ sourceMatchId: "a", homeMarketId: 0, awayMarketId: 7, marketId: "7" }, { sourceMatchId: "a", homeMarketId: "h", marketId: "m" }] }, [{ Matchs: { PredictFun: "a" } }]);
  expect(output.marketIds).toEqual(["7", "h", "m"]);
});
it("Polymarket outcome entries use the same match scope and do not contribute quote subscriptions", () => {
  const outcome = { eventSlug: "slug", homeTokenId: "outcome-token" }, quote = { sourceMatchId: "a", homeTokenId: "home", awayTokenId: "home" };
  const output = index.filterMarketIndexByClientMatches("Polymarket", { entries: [quote], outcomeEntries: [outcome, { eventSlug: "unmatched" }] }, [{ Matchs: { Polymarket: "a" } }, { Matchs: { Polymarket: "slug" } }]);
  expect(output.assetIds).toEqual(["home"]); expect(output.outcomeEntries).toEqual([outcome]);
  expect(output.outcomeEntries[0]).toBe(outcome);
});
it("non-array entries become empty and non-array outcomeEntries remain omitted", () => {
  const output = index.filterMarketIndexByClientMatches("Polymarket", { entries: {}, outcomeEntries: {} }, []);
  expect(output.entries).toEqual([]); expect(output.assetIds).toEqual([]); expect(output).not.toHaveProperty("outcomeEntries");
});
it("filter trims entry IDs but preserves whitespace in collected match IDs", () => {
  expect(index.filterMarketIndexByClientMatches("SXBet", { entries: [{ sourceMatchId: " a ", marketHash: "h" }] }, [{ Matchs: { SXBet: " a " } }]).entries).toEqual([]);
});
it("matching by slug still works when a truthy unmatched source ID exists", () => {
  const row = { sourceMatchId: "other", eventSlug: "a", marketHash: "h" };
  expect(index.filterMarketIndexByClientMatches("SXBet", { entries: [row] }, [{ Matchs: { SXBet: "a" } }]).entries[0]).toBe(row);
});
it("filtering does not mutate source indexes or matches", () => {
  const source = Object.freeze({ updatedAt: 1, entries: Object.freeze([Object.freeze({ sourceMatchId: "a", homeTokenId: "h" })]) });
  const matches = Object.freeze([Object.freeze({ Matchs: Object.freeze({ Polymarket: "a" }) })]);
  expect(index.filterMarketIndexByClientMatches("Polymarket", source, matches).assetIds).toEqual(["h"]);
});
