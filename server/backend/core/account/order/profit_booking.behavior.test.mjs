import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { betMoneyForProfitAggregate as stake, dedupeOrdersByUserOrderId as dedupe, moneyForProfitAggregate as money } from "./profit_cny.js";
import { forEachBookedProfitGroup as book, groupHomeTsFromRaw as home, groupRawOrdersForProfit as group } from "./group_home.js";
import { toDateKey } from "./date_key.js";
const at = new Date(2026, 9, 22, 23, 59).getTime();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at); });
afterEach(() => { vi.useRealTimers(); });

describe("profit aggregation and booking legacy behavior", () => {
  it("retains PF provider trimming and exact case with no monetary rounding", () => {
    expect(money({ provider: " PredictFun ", money: "2.5" })).toBe(2.5 * 6.65);
    expect(stake({ provider: "PredictFun", bet_money: "3.5" })).toBe(3.5 * 6.65);
    expect(money({ provider: "predictfun", money: 2.5 })).toBe(2.5);
    expect(money({ money: Infinity })).toBe(Infinity);
    expect(money({ money: "bad" })).toBe(0);
    expect(money(null)).toBe(0);
  });
  it("returns zero for PM Pending before reading money and treats sells differently for stake", () => {
    const pending = { provider: "Polymarket", status: "PENDING", get money() { throw Error("must skip"); }, get bet_money() { throw Error("must skip"); } };
    expect(money(pending)).toBe(0); expect(stake(pending)).toBe(0);
    const sell = { provider: "PredictFun", raw: { pfSide: "sell" }, money: 900, bet_money: 3 };
    expect(money(sell)).toBe(0); expect(stake(sell)).toBe(3 * 6.65);
    expect(money({ provider: "OB", status: "Reject", money: 7 })).toBe(7);
  });
  it("deduplicates normalized order identity but keeps user case and anonymous rows separate", () => {
    const a = { user_id: " U ", order_id: " AbC ", id: 1 }, b = { user_id: "U", order_id: "abc", id: 2 }, c = { user_id: "u", order_id: "ABC", id: 9 };
    const anonymous = { user_id: "", order_id: "abc" };
    expect(dedupe([a, anonymous, b, c, anonymous, null])).toEqual([b, anonymous, c, anonymous, null]);
  });
  it("prefers non-Reject and then greater or equal numeric id without finite validation", () => {
    const row = (id, status = "Win") => ({ user_id: "u", order_id: "x", id, status });
    const rejected = row(100, "Reject"), accepted = row(1), equal = row(1), lowerReject = row(200, "reject"), infinite = row(Infinity);
    expect(dedupe([rejected, accepted])[0]).toBe(accepted);
    expect(dedupe([accepted, equal])[0]).toBe(equal);
    expect(dedupe([accepted, lowerReject])[0]).toBe(lowerReject);
    expect(dedupe([infinite, row(999)])[0]).toBe(infinite);
  });
  it("retains the delimiter-based key behavior instead of introducing a new identity encoding", () => {
    const first = { user_id: "a|b", order_id: "c", id: 1 }, second = { user_id: "a", order_id: "b|c", id: 2 };
    expect(dedupe([first, second])).toEqual([second]);
  });
  it("emits nonzero groups before zero-link singles while preserving references and insertion order", () => {
    const a = { user_id: "u", link: 0 }, b = { user_id: " u ", link: "7" }, c = { user_id: "u", link: 7 }, d = { user_id: "u", link: -7 }, e = { user_id: "U", link: 7 };
    const result = group([a, b, c, d, e, null]);
    expect(result).toEqual([[b, c], [d], [e], [a], [null]]);
    expect(result[0][0]).toBe(b); expect(result[3][0]).toBe(a);
  });
  it("uses only the first group Link and restores every existing strategy base", () => {
    for (const base of [0, 4e15, 5e15, 6e15, 7e15]) for (const sign of [1, -1]) expect(home([{ link: sign * (base + at), create_at: at + 86400000 }])).toBe(at);
    expect(home([{ link: 1, create_at: at }, { link: at + 86400000, create_at: at + 86400000 }])).toBe(at);
    expect(home([{ link: 1e12 - 1, create_at: 7 }])).toBe(7);
    expect(home([{ link: 1e12, create_at: 7 }])).toBe(1e12);
  });
  it("selects earliest positive primary-leg time, falling back to sells only when no primary exists", () => {
    const sell = { provider: "Polymarket", raw: { pmSide: "sell" }, create_at: 1 }, buy = { provider: "Polymarket", raw: { pmSide: "buy" }, create_at: 3 };
    expect(home([sell, buy])).toBe(3); expect(home([sell, { ...sell, create_at: 2 }])).toBe(1);
    expect(home([{ create_at: -1 }, { create_at: "bad" }, { create_at: 0 }])).toBe(0);
    expect(home([])).toBe(0);
  });
  it("keeps fallback-to-now for zero timestamps and invalid-date strings for infinity", () => {
    const today = toDateKey(at);
    for (const raw of [undefined, null, 0, false, "", "bad"]) expect(toDateKey(raw)).toBe(today);
    expect(toDateKey(Infinity)).toBe("NaN-NaN-NaN");
    expect(toDateKey(" 1 ")).toBe(toDateKey(1));
    expect(() => toDateKey(Symbol("fixture"))).toThrow(TypeError);
  });
  it("books callbacks synchronously in group order and ignores returned promises", () => {
    const rows = [{ link: 0, create_at: at, order_id: "single" }, { link: 7, create_at: at, order_id: "group" }], trace = [];
    expect(book(rows, (items, date) => { trace.push([items[0].order_id, date]); return new Promise(() => {}); })).toBeUndefined();
    expect(trace).toEqual([["group", toDateKey(at)], ["single", toDateKey(at)]]);
  });
  it("propagates callback failures and stops remaining group callbacks", () => {
    const error = Error("callback"), seen = [];
    expect(() => book([{ link: 1 }, { link: 2 }], rows => { seen.push(rows[0].link); throw error; })).toThrow(error);
    expect(seen).toEqual([1]);
  });
  it("does not mutate frozen input arrays or rows and returns fresh result containers", () => {
    const first = Object.freeze({ user_id: "u", order_id: "one", link: 7, create_at: at }), rows = Object.freeze([first]);
    expect(dedupe(rows)).not.toBe(rows); expect(dedupe(rows)[0]).toBe(first);
    expect(group(rows)[0]).not.toBe(rows); expect(group(rows)[0][0]).toBe(first); expect(home(rows)).toBe(at);
  });
  it("retains coercion and getter read order instead of catching malformed values", () => {
    const trace = [], row = { get money() { trace.push("money"); return 7; }, get provider() { trace.push("provider"); return "OB"; } };
    expect(money(row)).toBe(7);
    expect(trace).toEqual(["provider", "provider", "money", "provider"]);
    const error = Error("coercion"); expect(() => group([{ link: { valueOf() { throw error; } } }])).toThrow(error);
  });
  it("retains nullish fallbacks and the distinction between sparse and explicit undefined rows", () => {
    expect(dedupe(null)).toEqual([]); expect(group(undefined)).toEqual([]); expect(home(null)).toBe(0);
    expect(() => dedupe({})).toThrow(TypeError); expect(() => group({})).toThrow(TypeError);
    expect(home(new Array(1))).toBe(0);
    expect(() => home([undefined])).toThrow(TypeError);
  });
});
