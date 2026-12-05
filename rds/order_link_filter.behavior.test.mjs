import assert from "node:assert/strict";
import { describe, it, vi } from "vitest";
import * as links from "./order_link_filter.js";

const at = 1_792_680_000_123;
describe("order link migration behavioral boundaries", () => {
  it.each([
    [links.MANUAL_LINK_BASE, "isManualLink", "isObSingleLink"],
    [links.OB_SINGLE_LINK_BASE, "isObSingleLink", "isLowOddsSingleLink"],
    [links.LOW_ODDS_LINK_BASE, "isLowOddsSingleLink", "isValueBetLink"],
  ])("preserves both ends of encoded interval %s", (base, predicate, next) => {
    const upper = predicate === "isManualLink" ? links.OB_SINGLE_LINK_BASE : predicate === "isObSingleLink" ? links.LOW_ODDS_LINK_BASE : links.VALUE_BET_LINK_BASE;
    assert.equal(links[predicate](-base), true);
    assert.equal(links[predicate](-(upper - 1)), true);
    assert.equal(links[predicate](-(base - 1)), false);
    assert.equal(links[predicate](-upper), false);
    assert.equal(links[next](-upper), true);
    assert.equal(links[predicate](base), false);
  });

  it.each([links.MANUAL_LINK_BASE, links.OB_SINGLE_LINK_BASE, links.LOW_ODDS_LINK_BASE, links.VALUE_BET_LINK_BASE])("retains encoded home time and half-open date windows %s", base => {
    const link = -(base + at);
    assert.equal(links.orderLinkSortKey(link), at);
    assert.equal(links.orderLinkSortKey(-link), at);
    assert.equal(links.orderBelongsToMsRange(link, at + 86400000, at, at + 1), true);
    assert.equal(links.orderBelongsToMsRange(link, at + 86400000, at - 1, at), false);
    assert.equal(links.isConfirmedClientBindLink(link), true);
  });

  it("retains the exact SQL expression, parameter coercion and alias trimming", () => {
    const home = "(CASE WHEN ABS(o.link) >= 7000000000000000 THEN ABS(o.link) - 7000000000000000 WHEN ABS(o.link) >= 6000000000000000 THEN ABS(o.link) - 6000000000000000 WHEN ABS(o.link) >= 5000000000000000 THEN ABS(o.link) - 5000000000000000 WHEN ABS(o.link) >= 4000000000000000 THEN ABS(o.link) - 4000000000000000 ELSE ABS(o.link) END)";
    assert.equal(links.sqlLinkHomeTsExpr("o.link"), home);
    assert.equal(links.sqlOrderBelongsToRange("2", "3", { alias: "o." }), `((ABS(o.link) >= 1000000000000 AND ${home} >= $2 AND ${home} < $3) OR ((o.link IS NULL OR ABS(o.link) < 1000000000000) AND o.create_at >= $2 AND o.create_at < $3))`);
    assert.equal(links.sqlOrderBelongsToRange(2, 3, { alias: 0 }), links.sqlOrderBelongsToRange(2, 3));
    assert.throws(() => links.sqlOrderBelongsToRange(2, 3, null), TypeError);
  });

  it("keeps create_at fallback and raw numeric coercions", () => {
    assert.equal(links.orderBelongsToMsRange(42, String(at), at, at + 1), true);
    assert.equal(links.orderBelongsToMsRange(null, "bad", 0, 1), true);
    assert.equal(links.orderLinkSortKey(Infinity), Infinity);
    assert.equal(links.orderLinkSortKey("bad"), 0);
    assert.equal(links.isHashLink(Infinity), true);
    assert.equal(links.isHashLink(-1), false);
    assert.equal(links.isSingleLegRateLink(-1), true);
  });

  it("keeps exact tolerance, equality and nearer-link protection", () => {
    const row = { link: at + 100, create_at: at };
    assert.equal(links.shouldAllowOrderBind(row, at + 90000), true);
    assert.equal(links.shouldAllowOrderBind(row, at + 90001), false);
    assert.equal(links.shouldAllowOrderBind({ link: at + 100000, create_at: at }, at + 90001), true);
    assert.equal(links.shouldAllowOrderBind({ link: at, create_at: 0 }, at), true);
    assert.equal(links.shouldAllowOrderBind({ link: at, create_at: 0 }, at + 1), false);
    assert.equal(links.shouldAllowOrderBind(row, -at), true);
  });

  it.each([at, at - 1, at + 1000, 42])("preserves placeholder notifications and inherited older binds %s", placeholder => {
    const row = { link: placeholder, create_at: at }, inherited = at - 600000;
    assert.equal(links.shouldAllowOrderBind(row, inherited), placeholder !== at + 1000);
    assert.equal(links.shouldFireOrderBoundHook(row, inherited), true);
    assert.equal(links.shouldFireOrderBoundHook(row, placeholder), false);
    assert.equal(links.shouldFireOrderBoundHook(row, -inherited), false);
  });

  it("keeps nullish aliases and rejects unknown or different map slots", () => {
    const a = { Match: "LoL: A vs B - Game 2 Winner", Bet: "[地图 2] 获胜" };
    assert.equal(links.isSameOrderMatchMap(a, { match: "B vs A", bet: "Map 2 Winner" }), true);
    assert.equal(links.isSameOrderMatchMap({ ...a, match: "" }, a), false);
    assert.equal(links.isSameOrderMatchMap({ ...a, bet: "" }, a), false);
    assert.equal(links.isSameOrderMatchMap(a, { match: "B vs A", bet: "[全场] 获胜" }), false);
    assert.equal(links.isSameOrderMatchMap(null, a), false);
  });

  it("preserves provider casing and early visibility returns", () => {
    assert.equal(links.isPbHashOrder(42, " PB "), true);
    assert.equal(links.isPbHashOrder(42, "pb"), false);
    assert.equal(links.isOrderListVisible(42, " PB "), false);
    assert.equal(links.isOrderListVisible(42, "pb"), true);
    const provider = { toString() { throw new Error("must not read provider"); } };
    assert.equal(links.isOrderListVisible(-1, provider), true);
    assert.equal(links.isPbHashOrder(at, provider), false);
  });

  it("preserves clock reads for defaults and invalid fallback values", () => {
    let reads = 0;
    const clock = vi.spyOn(Date, "now").mockImplementation(() => at + ++reads);
    try {
      assert.equal(links.placeholderLinkFromCreateAt(at), at); assert.equal(reads, 1);
      assert.equal(links.placeholderLinkFromCreateAt(0, 0), at + 2); assert.equal(reads, 2);
      assert.equal(links.placeholderLinkFromInsertAt(), at + 3); assert.equal(reads, 3);
      assert.equal(links.placeholderLinkFromInsertAt(0), at + 4); assert.equal(reads, 4);
      assert.equal(links.backendBindLinkFromCreateAt(0), at + 4); assert.equal(reads, 5);
    } finally { clock.mockRestore(); }
  });

  it("preserves raw conversion errors and repeated getter evaluation", () => {
    const error = new Error("raw conversion"), value = { valueOf() { throw error; } };
    assert.throws(() => links.isConfirmedClientBindLink(value), candidate => candidate === error);
    const trace = [], row = { get link() { trace.push("link"); return at + 10; }, get create_at() { trace.push("create_at"); return at; } };
    assert.equal(links.shouldAllowOrderBind(row, at + 90001), false);
    assert.deepEqual(trace, ["link", "create_at", "create_at", "create_at"]);
    let reads = 0;
    assert.equal(links.isConfirmedClientBindLink({ valueOf() { reads++; return 0; } }), false);
    assert.equal(reads, 6);
  });
});
