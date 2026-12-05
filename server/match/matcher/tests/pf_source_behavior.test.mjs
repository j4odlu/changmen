import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ index: null, reads: 0, error: null }));
vi.mock("@changmen/storage/predictfun_market_index", () => ({
  readPredictFunMarketIndex() { fixture.reads++; if (fixture.error) throw fixture.error; return fixture.index; },
}));
import { __resetPfTokenMarketCacheForTests as reset, predictFunMarketIdByToken as lookup, attachPredictFunMarketIds as attach } from "../ops/pf_bet_source.ts";

beforeEach(() => { fixture.index = null; fixture.reads = 0; fixture.error = null; reset(); });
function index(updatedAt, entries) { fixture.index = { updatedAt, entries }; }

describe("PredictFun source behavior preserved during TS migration", () => {
  it("returns empty tokens without reading storage", () => {
    for (const token of [undefined, null, false, 0, NaN, "", "  "]) assert.equal(lookup(token), "");
    assert.equal(fixture.reads, 0);
  });

  it("trims token and market strings and preserves per-side mappings", () => {
    index(1, [{ homeTokenId: " h ", awayTokenId: " a ", homeMarketId: " hm ", awayMarketId: " am " }]);
    assert.equal(lookup(" h "), "hm");
    assert.equal(lookup("a"), "am");
    assert.equal(fixture.reads, 2);
  });

  it("falls back from missing away market to home and lets later duplicate tokens win", () => {
    index(1, [{ homeTokenId: "h", awayTokenId: "a", homeMarketId: "first" }, { homeTokenId: "h", homeMarketId: "second", awayTokenId: "h", awayMarketId: "last" }]);
    assert.equal(lookup("h"), "last");
    assert.equal(lookup("a"), "first");
  });

  it("keeps whitespace away market behavior and ignores mappings without both values", () => {
    index(1, [{ homeTokenId: "h", awayTokenId: "a", homeMarketId: "home", awayMarketId: " " }, { homeTokenId: "", homeMarketId: "ignored" }, { homeTokenId: "no-market" }]);
    assert.equal(lookup("h"), "home");
    assert.equal(lookup("a"), "");
    assert.equal(lookup("no-market"), "");
  });

  it("rereads storage but rebuilds only when the numeric timestamp changes", () => {
    index(7, [{ homeTokenId: "h", homeMarketId: "old" }]);
    assert.equal(lookup("h"), "old");
    index("7", [{ homeTokenId: "h", homeMarketId: "new" }]);
    assert.equal(lookup("h"), "old");
    index(8, [{ homeTokenId: "h", homeMarketId: "new" }]);
    assert.equal(lookup("h"), "new");
    assert.equal(fixture.reads, 3);
  });

  it("preserves the initial minus-one timestamp and normalizes invalid timestamps to zero", () => {
    index(-1, [{ homeTokenId: "h", homeMarketId: "skipped" }]);
    assert.equal(lookup("h"), "");
    index(NaN, [{ homeTokenId: "h", homeMarketId: "zero" }]);
    assert.equal(lookup("h"), "zero");
    index(undefined, [{ homeTokenId: "h", homeMarketId: "same-zero" }]);
    assert.equal(lookup("h"), "zero");
    reset();
    assert.equal(lookup("h"), "same-zero");
  });

  it("keeps the old cache when a read or rebuild throws", () => {
    index(1, [{ homeTokenId: "h", homeMarketId: "old" }]);
    assert.equal(lookup("h"), "old");
    fixture.error = Error("read fixture");
    assert.throws(() => lookup("h"), error => error === fixture.error);
    fixture.error = null;
    index(2, [{ homeTokenId: "h", homeMarketId: "partial" }, null]);
    assert.throws(() => lookup("h"), TypeError);
    index(1, [{ homeTokenId: "h", homeMarketId: "changed" }]);
    assert.equal(lookup("h"), "old");
  });

  it("direct MarketID overrides both sides without invoking lookup", () => {
    const src = { HomeID: "h", AwayID: "a", tag: { keep: true } };
    const returned = attach(src, { MarketID: " m " }, () => { throw Error("lookup forbidden"); });
    assert.equal(returned, src);
    assert.equal(src.HomeMarketID, "m");
    assert.equal(src.AwayMarketID, "m");
    assert.deepEqual(src.tag, { keep: true });
  });

  it("uses truthy source IDs before bet IDs without trimming lookup arguments", () => {
    const calls = [], src = { HomeID: 0, AwayID: " a " };
    attach(src, { SourceHomeID: " h ", SourceAwayID: "ignored" }, token => { calls.push(token); return token === " h " ? "home" : ""; });
    assert.deepEqual(calls, [" h ", " a "]);
    assert.equal(src.HomeMarketID, "home");
    assert.equal(src.AwayMarketID, "home");
  });

  it("does not clear existing fields when lookups return empty", () => {
    const src = { HomeMarketID: "existing-h", AwayMarketID: "existing-a" };
    assert.equal(attach(src, null, () => ""), src);
    assert.deepEqual(src, { HomeMarketID: "existing-h", AwayMarketID: "existing-a" });
  });

  it("does not copy an away-only result to home", () => {
    const src = { HomeID: "h", AwayID: "a" };
    attach(src, {}, token => token === "a" ? "away" : "");
    assert.equal(Object.hasOwn(src, "HomeMarketID"), false);
    assert.equal(src.AwayMarketID, "away");
  });

  it("finishes both lookups before writing either field", () => {
    const src = { HomeID: "h", AwayID: "a" }, calls = [];
    assert.throws(() => attach(src, {}, token => { calls.push(token); if (token === "a") throw Error("away fixture"); return "home"; }), /away fixture/);
    assert.deepEqual(calls, ["h", "a"]);
    assert.equal(Object.hasOwn(src, "HomeMarketID"), false);
    assert.equal(Object.hasOwn(src, "AwayMarketID"), false);
  });

  it("preserves partial mutation when the second field is not writable", () => {
    const src = Object.defineProperty({}, "AwayMarketID", { value: "locked", writable: false });
    assert.throws(() => attach(src, { MarketID: "market" }), TypeError);
    assert.equal(src.HomeMarketID, "market");
    assert.equal(src.AwayMarketID, "locked");
  });

  it("returns frozen misses unchanged and throws when a write is needed", () => {
    const src = Object.freeze({ HomeID: "h", AwayID: "a" });
    assert.equal(attach(src, {}, () => ""), src);
    assert.throws(() => attach(src, { MarketID: "m" }), TypeError);
  });

  it("default projection uses the shared token cache and preserves source reference", () => {
    index(1, [{ homeTokenId: "h", awayTokenId: "a", homeMarketId: "hm", awayMarketId: "am" }]);
    const src = { HomeID: "h", AwayID: "a" };
    assert.equal(attach(src, undefined), src);
    assert.deepEqual(src, { HomeID: "h", AwayID: "a", HomeMarketID: "hm", AwayMarketID: "am" });
    assert.equal(fixture.reads, 2);
  });
});
