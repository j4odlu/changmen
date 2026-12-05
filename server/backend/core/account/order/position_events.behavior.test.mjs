import { describe, expect, it } from "vitest";
import {
  normalizePositionSellEvent as normalize, readPositionSellEvents as read,
  collectIncomingPositionSellEvents as collect, upsertPositionSellEvents as upsert,
  applyPositionEventsOnSave as apply, sellDbRowToPositionEvent as fromRow,
} from "./position_events.js";

describe("position sell event persistence boundaries", () => {
  it("uses nullish id precedence and trims only the selected identity", () => {
    for (const input of [null, undefined, false, 1, "x", [], () => {}]) expect(normalize(input)).toBe(null);
    expect(normalize({ id: "", orderId: "fallback" })).toBe(null);
    expect(normalize({ id: " ", orderId: "fallback" })).toBe(null);
    expect(normalize({ id: 0, orderId: "fallback" }).id).toBe("0");
    expect(normalize({ id: null, orderId: " X " }).id).toBe("X");
  });

  it("retains numeric coercions and the existing asymmetry between time and monetary fields", () => {
    const result = normalize({ id: "x", at: Infinity, shares: -2, proceeds: "3", price: 2, pnl: null });
    expect(result).toEqual({ id: "x", at: Infinity, shares: -2, proceeds: 3, price: 2, pnl: 0 });
    expect(normalize({ id: "x", at: 0, createAt: 99, shares: Infinity, proceeds: NaN, price: 0, pnl: "bad" })).toEqual({ id: "x", at: 0, shares: 0, proceeds: 0 });
    expect(normalize({ id: "x", at: null, createAt: "7" }).at).toBe(7);
    expect(normalize({ id: "x", shares: -0 }).shares).toBe(-0);
  });

  it("lowercases origin without trimming and preserves nonblank status whitespace", () => {
    expect(normalize({ id: "x", origin: "EXTERNAL", status: " Closed " })).toMatchObject({ origin: "external", status: " Closed " });
    expect(normalize({ id: "x", origin: " external ", status: " " })).not.toHaveProperty("origin");
    expect(normalize({ id: "x", status: false }).status).toBe("false");
    expect(normalize({ id: "x", status: 0 }).status).toBe("0");
  });

  it("chooses a nonempty canonical bag before validating its entries", () => {
    expect(read({ positionEvents: { sells: [null, {}] }, sells: [{ id: "top" }] })).toEqual([]);
    expect(read({ positionEvents: { sells: [] }, sells: [{ id: "top" }] }).map(event => event.id)).toEqual(["top"]);
    const array = Object.assign([], { sells: [{ id: "nested" }] });
    expect(read({ positionEvents: array, sells: [{ id: "top" }] }).map(event => event.id)).toEqual(["top"]);
    expect(collect({ positionEvents: array }, {}).map(event => event.id)).toEqual(["nested"]);
  });

  it("reads inherited bags but collects only own outer fields", () => {
    const raw = Object.create({ positionEvents: { sells: [{ id: "inherited" }] }, sells: [{ id: "alias" }] });
    expect(read(raw).map(event => event.id)).toEqual(["inherited"]);
    expect(collect(raw, {})).toEqual([]);
    expect(collect({ positionEvents: Object.create({ sells: [{ id: "nested inherited" }] }) }, {}).map(event => event.id)).toEqual(["nested inherited"]);
  });

  it("reads the first case-insensitive duplicate and preserves stable timestamp ties", () => {
    const first = Object.freeze({ id: " A ", at: 5, shares: 1 }), duplicate = Object.freeze({ id: "a", at: 1, shares: 99 });
    const raw = Object.freeze({ sells: Object.freeze([first, duplicate, { id: "b", at: 5 }, { id: "c", at: -1 }]) });
    const result = read(raw);
    expect(result.map(event => event.id)).toEqual(["c", "A", "b"]);
    expect(result[1].shares).toBe(1);
    expect(result[1]).not.toBe(first);
  });

  it("collects incoming canonical, incoming alias, merged canonical and merged alias in order", () => {
    const result = collect({ positionEvents: { sells: [{ id: "x", at: 4, shares: 1 }] }, sells: [{ id: "X", shares: 2 }, { id: "y", at: 3 }] },
      { positionEvents: { sells: [{ id: "Y", shares: 3 }, { id: "z", at: 2 }] }, sells: [{ id: "w", at: 1 }] });
    expect(result.map(event => event.id)).toEqual(["x", "y", "z", "w"]);
    expect(result[0].shares).toBe(1);
  });

  it("upserts last duplicates while retaining absent optional fields and replacing required fields", () => {
    const previous = Object.freeze([{ id: "X", at: 3, shares: 2, proceeds: 4, price: 0.5, pnl: 1, status: "closed" }, { id: "x", at: 2, shares: 3, price: 0.6 }]);
    const result = upsert(previous, Object.freeze([{ id: "x", shares: 7 }, { id: "X", proceeds: 8 }]));
    expect(result).toEqual([{ id: "X", at: 0, shares: 0, proceeds: 8, price: 0.6 }]);
    expect(upsert([{ id: "x", price: 0.5, pnl: 1, status: "closed" }], [{ id: "X" }])[0]).toMatchObject({ price: 0.5, pnl: 1, status: "closed" });
    expect(upsert(new Set([{ id: "set" }]), null).map(event => event.id)).toEqual(["set"]);
  });

  it("keeps previous sells on empty input and merges metadata without cloning nested extras", () => {
    const extra = Object.freeze({ retained: true });
    const previous = Object.freeze({ positionEvents: Object.freeze({ sells: Object.freeze([{ id: "old" }]), oldMeta: extra, shared: "old" }) });
    const incoming = Object.freeze({ positionEvents: Object.freeze({ sells: Object.freeze([]), shared: "new" }) });
    const merged = { ...incoming, sells: [] };
    expect(apply(merged, previous, incoming)).toBe(merged);
    expect(merged.positionEvents.oldMeta).toBe(extra);
    expect(merged.positionEvents.shared).toBe("new");
    expect(read(merged).map(event => event.id)).toEqual(["old"]);
    expect(merged).not.toHaveProperty("sells");
  });

  it("removes empty event shells while retaining other own enumerable metadata", () => {
    const withMeta = { positionEvents: { sells: [], keep: 1 }, sells: [] };
    apply(withMeta, {}, {});
    expect(withMeta).toEqual({ positionEvents: { keep: 1 } });
    const empty = { positionEvents: { sells: [] } };
    apply(empty, {}, {});
    expect(empty).toEqual({});
    const primitive = { positionEvents: "legacy", sells: [] };
    apply(primitive, {}, {});
    expect(primitive).toEqual({ positionEvents: "legacy" });
  });

  it("strips sell-row fields before reading previous or incoming bags and keeps row identity", () => {
    const poison = new Proxy({}, { get() { throw Error("unexpected bag read"); } });
    const merged = { positionEvents: {}, sells: [], keep: 1 };
    expect(apply(merged, poison, poison, { isSellRow: true })).toBe(merged);
    expect(merged).toEqual({ keep: 1 });
    for (const value of [null, undefined, false, 7, "row"]) expect(apply(value, poison, poison, null)).toBe(value);
    expect(() => apply({}, {}, {}, null)).toThrow(TypeError);
  });

  it("preserves mutation errors on frozen targets and getter failure order", () => {
    expect(() => apply(Object.freeze({ sells: [] }), {}, {}, { isSellRow: true })).toThrow(TypeError);
    const failure = Error("id getter"), trace = [];
    expect(() => normalize({ get id() { trace.push("id"); throw failure; }, get shares() { trace.push("shares"); return 1; } })).toThrow(failure);
    expect(trace).toEqual(["id"]);
    expect(() => normalize({ id: "x", shares: Symbol("shares") })).toThrow(TypeError);
  });

  it("retains sparse bag handling and skips invalid entries", () => {
    const bag = new Array(2); bag.push({ id: "x" }, null);
    expect(read({ sells: bag }).map(event => event.id)).toEqual(["x"]);
    expect(collect({ sells: bag }, {}).map(event => event.id)).toEqual(["x"]);
    expect(upsert(bag, []).map(event => event.id)).toEqual(["x"]);
  });

  it("maps PM cash in native units with the existing GTC CNY conversion and rounding", () => {
    const raw = Object.freeze({ pmSide: "SELL", pmBuyOrderId: " buy ", pmShares: 2, pmFillPrice: 0.55, pmStakeUsdc: 99, pmOrigin: "external", pmRealizedPnlUsdc: -1 });
    const row = Object.freeze({ order_id: " sell ", provider: " Polymarket ", create_at: 7, bet_money: 66.5, raw });
    expect(fromRow(row)).toMatchObject({ buyId: "buy", event: { id: "sell", at: 7, proceeds: 99, origin: "external", pnl: -1 } });
    expect(fromRow({ ...row, raw: { ...raw, pmGtcExecutionId: "gtc" } }).event.proceeds).toBe(10);
    expect(fromRow({ ...row, bet_money: 1, raw: { ...raw, pmGtcExecutionId: "gtc" } }).event.proceeds).toBe(0.1504);
    expect(fromRow({ ...row, bet_money: Infinity, raw: { ...raw, pmGtcExecutionId: "gtc" } }).event.proceeds).toBe(99);
    expect(fromRow({ ...row, bet_money: -6.65, raw: { ...raw, pmGtcExecutionId: "gtc" } }).event.proceeds).toBe(-1);
  });

  it("maps PF cash without conversion, clamps invalid or negative proceeds and keeps closed status", () => {
    const row = { order_id: "sell", provider: "PredictFun", raw: { pfSide: "sell", pfBuyOrderId: 0, pfShares: 2, pfBookPrice: 2 } };
    for (const bet_money of [-1, Infinity, "bad", undefined]) expect(fromRow({ ...row, bet_money })).toMatchObject({ buyId: "0", event: { proceeds: 0, origin: "changmen", status: "closed", price: 2 } });
    expect(fromRow({ ...row, bet_money: "12.3" }).event.proceeds).toBe(12.3);
  });

  it("rejects non-sell or missing-parent rows without provider aliases or side trimming", () => {
    for (const row of [null, undefined, false, {}, { order_id: "", provider: "Polymarket" }, { order_id: "x", Type: "Polymarket", raw: { pmSide: "sell", pmBuyOrderId: "b" } }, { order_id: "x", provider: "Polymarket", raw: { pmSide: " SELL ", pmBuyOrderId: "b" } }, { order_id: "x", provider: "Polymarket", raw: { pmSide: "sell", pmBuyOrderId: " " } }]) expect(fromRow(row)).toBe(null);
  });
});
