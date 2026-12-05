import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ orders: vi.fn(), logs: vi.fn(), merge: vi.fn(), trace: [] }));
vi.mock("@changmen/db", () => ({ fetchOrdersForMonthAggregate: state.orders, fetchMoneyLogsForMonthAggregate: state.logs }));
vi.mock("./order_store.js", async () => ({ mergePredictionBuySellSiblings: state.merge, toDateKey: (await import("./order/date_key.js")).toDateKey }));
import { getMonthReport as report } from "./report_service.js";

const at = day => new Date(2026, 5, day, 12).getTime();
const order = (fields = {}) => ({ user_id: "u", order_id: "one", create_at: at(3), money: 10, bet_money: 100, status: "Win", provider: "OB", ...fields });
beforeEach(() => {
  vi.resetAllMocks(); state.trace = []; vi.useFakeTimers(); vi.setSystemTime(new Date("2026-03-01T00:30:00+08:00"));
  state.orders.mockImplementation(async () => { state.trace.push("orders"); return []; });
  state.logs.mockImplementation(async () => { state.trace.push("logs"); return []; });
  state.merge.mockImplementation(async rows => { state.trace.push("merge"); return rows; });
});
afterEach(() => { vi.useRealTimers(); });

describe("monthly report legacy financial boundaries", () => {
  it("retains month length and raw month spelling without new format validation", async () => {
    for (const [month, days, first] of [["2024-02", 29, "2024-02-01"], ["2026-02", 28, "2026-02-01"], ["2026-2", 28, "2026-02-01"], ["2026-02-extra", 28, "2026-02-01"], ["2026-13", 31, "2026-13-01"]]) {
      const result = await report(month);
      expect(result.month).toBe(month); expect(result.list).toHaveLength(days); expect(result.list[0].Date).toBe(first);
    }
  });
  it("uses UTC default month but local month for a malformed truthy string", async () => {
    const now = new Date(), local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    expect((await report()).month).toBe(now.toISOString().slice(0, 7));
    expect((await report("bad")).month).toBe(local);
    await expect(report(7)).rejects.toThrow(TypeError);
  });
  it("treats blank users with an empty visible set as empty without DB reads", async () => {
    for (const userId of [undefined, null, "", " \t", 0, false]) {
      const result = await report("2026-06", userId, []);
      expect(result.userId).toBeUndefined(); expect(result.total.OrderCount).toBe(0);
    }
    expect(state.orders).not.toHaveBeenCalled(); expect(state.logs).not.toHaveBeenCalled();
    expect(state.merge).toHaveBeenCalledTimes(6); expect(state.merge).toHaveBeenLastCalledWith([]);
  });
  it("keeps nonblank user precedence and passes team scope by reference", async () => {
    const scope = Object.freeze(["team-u"]);
    expect((await report("2026-06", " Mixed ", scope)).userId).toBe("Mixed");
    expect(state.orders).toHaveBeenLastCalledWith("2026-06", "Mixed", scope);
    expect(state.orders.mock.calls[0][2]).toBe(scope);
    await report("2026-06", "u", []); expect(state.orders).toHaveBeenLastCalledWith("2026-06", "u", []);
    expect(state.trace).toEqual(["orders", "merge", "logs", "orders", "merge", "logs"]);
  });
  it("filters sports both before and after sibling merging", async () => {
    const sports = order({ raw: { domain: " SPORTS " } }), esports = order({ order_id: "esport", raw: { domain: "esport" } });
    state.orders.mockResolvedValue([sports, esports]); state.merge.mockResolvedValue([sports, esports]);
    const result = await report("2026-06");
    expect(state.merge).toHaveBeenCalledWith([esports]); expect(result.total.OrderCount).toBe(1); expect(result.total.Profit).toBe(10);
  });
  it("skips exact Reject and case-insensitive PM pending without broadening other statuses", async () => {
    state.orders.mockResolvedValue([
      order({ order_id: "reject", status: "Reject", money: 900 }),
      order({ order_id: "lower-reject", status: "reject", money: 5 }),
      order({ order_id: "pending", status: "PENDING", provider: "Polymarket", money: 900 }),
      order({ order_id: "ob-pending", status: "Pending", money: 7 }),
    ]);
    expect((await report("2026-06")).total).toMatchObject({ Profit: 12, BetMoney: 200, OrderCount: 2 });
  });
  it("deduplicates by user and case-insensitive order ID with non-Reject/newest preference", async () => {
    state.orders.mockResolvedValue([
      order({ id: 100, order_id: " SAME ", player_id: 1, status: "Reject", money: 900 }),
      order({ id: 1, order_id: "same", player_id: 2, money: 5 }),
      order({ id: 2, order_id: "Same", player_id: 3, money: 7 }),
      order({ id: 3, order_id: "same", user_id: "other", money: 9 }),
    ]);
    expect((await report("2026-06")).total).toMatchObject({ Profit: 16, BetMoney: 200, OrderCount: 2 });
  });
  it("excludes PM/PF sells from counts and applies the unchanged PF currency conversion", async () => {
    state.orders.mockResolvedValue([
      order({ order_id: "pm-sell", provider: "Polymarket", raw: { pmSide: "sell" }, money: 900 }),
      order({ order_id: "pf-sell", provider: "PredictFun", raw: { pfSide: "sell" }, money: 900 }),
      order({ order_id: "pf-buy", provider: "PredictFun", raw: { pfSide: "buy" }, money: 2, bet_money: 3 }),
      order({ order_id: "ob", raw: { pmSide: "sell" }, money: 4, bet_money: 5 }),
    ]);
    const result = await report("2026-06");
    expect(result.total.Profit).toBeCloseTo(2 * 6.65 + 4); expect(result.total.BetMoney).toBeCloseTo(3 * 6.65 + 5); expect(result.total.OrderCount).toBe(2);
  });
  it("preserves money-log type spelling, Number conversion and out-of-month filtering", async () => {
    state.logs.mockResolvedValue([
      { create_at: at(3), type: "Recharge", money: "12" }, { create_at: at(3), type: "Withdraw", money: -2 },
      { create_at: at(3), type: "Lose", money: 3 }, { create_at: at(3), type: "recharge", money: 900 },
      { create_at: at(3), type: "Recharge", money: "bad" }, { create_at: new Date(2026, 6, 1).getTime(), type: "Recharge", money: 900 },
    ]);
    expect((await report("2026-06")).total).toMatchObject({ Deposit: 12, Withdraw: -2, Hacked: 3, Wallet: 14, RealProfit: -3 });
  });
  it("recomputes total derived fields without summing daily profit rates", async () => {
    state.orders.mockResolvedValue([order({ money: 10, bet_money: 100 }), order({ order_id: "two", create_at: at(4), money: 30, bet_money: 100 })]);
    const result = await report("2026-06");
    expect(result.total.Rate).toBe(0.2); expect(result.total.RealProfit).toBe(40); expect(result.total.Date).toBe("total");
    expect(Object.keys(result.total)).toEqual(["Date", "Profit", "OrderCount", "BetMoney", "Rate", "Hacked", "RealProfit", "Deposit", "Withdraw", "Wallet"]);
    expect(result.list[0]).not.toBe(result.list[1]); expect(result.total).not.toBe(result.list[0]);
  });
  it("keeps source rows unchanged and ignores an order group assigned outside the report month", async () => {
    const input = Object.freeze(order({ link: new Date(2026, 4, 31, 23).getTime(), raw: Object.freeze({}) }));
    state.orders.mockResolvedValue(Object.freeze([input]));
    const result = await report("2026-06");
    expect(result.total.OrderCount).toBe(0); expect(result.total.Profit).toBe(0); expect(input.money).toBe(10);
  });
  it("propagates read/merge failures in sequence without converting them to empty reports", async () => {
    const error = Error("fixture database"); state.orders.mockRejectedValue(error);
    await expect(report("2026-06")).rejects.toBe(error); expect(state.merge).not.toHaveBeenCalled(); expect(state.logs).not.toHaveBeenCalled();
    state.orders.mockResolvedValue([]); state.merge.mockRejectedValue(error);
    await expect(report("2026-06")).rejects.toBe(error); expect(state.logs).not.toHaveBeenCalled();
    state.merge.mockResolvedValue([]); state.logs.mockRejectedValue(error);
    await expect(report("2026-06")).rejects.toBe(error);
  });
  it("retains nullish collection fallbacks without adding validation for malformed objects", async () => {
    state.orders.mockResolvedValue(null); state.logs.mockResolvedValue(undefined);
    expect((await report("2026-06")).total.OrderCount).toBe(0);
    state.orders.mockResolvedValue({}); await expect(report("2026-06")).rejects.toThrow(TypeError);
    state.orders.mockResolvedValue([]); state.logs.mockResolvedValue({}); await expect(report("2026-06")).rejects.toThrow(TypeError);
  });
});
