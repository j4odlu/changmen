import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => Object.fromEntries(["read", "write", "patch", "players", "date", "page", "player", "bind", "rebind", "rank", "profiles", "links", "parents", "children"].map(name => [name, vi.fn()])));
const execution = vi.hoisted(() => vi.fn());
vi.mock("@changmen/db", async () => ({
  ...await import("@changmen/db/order_link_filter.js"),
  fetchOrdersByPlayerOrderIdsStrict: db.read, upsertOrders: db.write, patchRayMonitorOrders: db.patch,
  fetchPlayersByIdsIncludingDeleted: db.players, fetchOrdersByDate: db.date, fetchOrdersByDatePage: db.page, fetchOrdersByPlayer: db.player,
  updateOrderBind: db.bind, rebindOrderLink: db.rebind, fetchOrdersForProfitAggregate: db.rank, fetchProfiles: db.profiles,
  fetchOrdersByLinks: db.links, fetchOrdersByUserOrderIds: db.parents, fetchPredictionSellsByBuyOrderIds: db.children,
}));
vi.mock("../orderModes/saveRows.js", () => ({ saveRowsByExecution: execution }));
import { saveOrder, mergeOrderLogicalSave, listByDate, listByDatePage, listByPlayer, attachPlayerDisplayToClientOrders as attach, saveOrderBind, parseOrderBindRow, rebindOrderLink, listUserProfitRank } from "./order_store.js";
import { verifyOrderExecution } from "../orderModes/orderMetadata.js";
const at = new Date(2026, 9, 20, 12).getTime();
const order = fields => ({ orderId: "order", provider: "OB", createAt: at, status: "none", money: 7, betMoney: 8, ...fields });
beforeEach(() => {
  for (const fn of Object.values(db)) fn.mockReset();
  for (const name of ["read", "players", "date", "player", "rank", "profiles", "links", "parents", "children"]) db[name].mockResolvedValue([]);
  for (const name of ["write", "patch", "bind"]) db[name].mockResolvedValue(true);
  db.page.mockResolvedValue({ rows: [], total: 999 });
  execution.mockReset().mockResolvedValue(true);
  vi.spyOn(Date, "now").mockReturnValue(at);
});
afterEach(() => vi.restoreAllMocks());

describe("order store orchestration boundaries", () => {
  it("retains user/array validation and empty batch shortcuts without reads", async () => {
    expect(await saveOrder(7, [order()], "")).toBe(false);
    expect(await saveOrder(7, {}, "u")).toBe(false);
    expect(await saveOrder(7, [], "u")).toBe(true);
    expect(db.read).not.toHaveBeenCalled();
    expect(db.write).not.toHaveBeenCalled();
  });

  it("prefetches original and parent IDs in input order without deduplication", async () => {
    await saveOrder(7, [order({ pmBuyOrderId: " parent " }), order({ orderId: "second", pfBuyOrderId: "parent" })], "u");
    expect(db.read).toHaveBeenCalledWith(7, "u", ["order", "parent", "second", "parent"]);
    expect(db.write.mock.calls[0][0].map(row => row.order_id)).toEqual(["order", "second"]);
  });

  it("aborts after strict read failure before any write and retains the error boundary", async () => {
    const failure = Error("strict read"); db.read.mockRejectedValue(failure);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await saveOrder(7, [order()], "u")).toBe(false);
    expect(log).toHaveBeenCalledWith("[order] saveOrder 读既有订单失败，已中止保存以防覆盖账本:", "strict read");
    expect(db.write).not.toHaveBeenCalled(); expect(execution).not.toHaveBeenCalled();
  });

  it("keeps stored ID casing, time and confirmed link on repeated saves", async () => {
    const prev = Object.freeze({ order_id: "ORDER", provider: "OB", create_at: at - 100, link: -at, raw: {} });
    db.read.mockResolvedValue([prev]);
    await saveOrder("7", [order({ orderId: "order", createAt: at + 100, link: at + 200 })], " u ");
    expect(db.write.mock.calls[0][0][0]).toMatchObject({ user_id: " u ", player_id: 7, order_id: "ORDER", create_at: at - 100, link: -at });
    expect(prev.order_id).toBe("ORDER");
  });

  it("retains fallback ID/time generation and PascalCase date precedence", async () => {
    await saveOrder(7, [order({ orderId: "", createAt: "bad" }), order({ orderId: "second", createAt: null, CreateAt: at - 1 })], "u");
    const rows = db.write.mock.calls[0][0];
    expect(rows[0]).toMatchObject({ order_id: `7-${at}`, create_at: at, link: at - 1 });
    expect(rows[1].create_at).toBe(at - 1);
  });

  it("injects fallback provider before PF merge while preserving explicit truthy Type precedence", async () => {
    const first = order({ provider: undefined, pfSide: "sell", money: 99 }), second = order({ orderId: "second", provider: undefined, Type: "OB", pfSide: "sell", money: 99 });
    await saveOrder(7, [first, second], "u", "PredictFun");
    const rows = db.write.mock.calls[0][0];
    expect(rows[0]).toMatchObject({ provider: "PredictFun", money: 0 });
    expect(rows[1]).toMatchObject({ provider: "OB", money: 99 });
    expect(first.provider).toBeUndefined();
  });

  it("rejects an entire monitor batch with a missing or non-RAY existing row", async () => {
    db.read.mockResolvedValue([{ order_id: "order", provider: "RAY", raw: {} }]);
    expect(await saveOrder(7, [order({ provider: "RAY" }), order({ orderId: "missing", provider: "RAY" })], "u", "", { rayMonitorOnly: true })).toBe(false);
    expect(db.patch).not.toHaveBeenCalled();
    expect(db.write).not.toHaveBeenCalled();
  });

  it("patches monitor rows exclusively and skips terminal rows with the existing status rules", async () => {
    db.read.mockResolvedValue([{ order_id: "order", provider: "RAY", status: "WIN", raw: {} }, { order_id: "second", provider: "RAY", status: " Win ", raw: {} }]);
    await saveOrder(7, [order({ provider: "RAY" }), order({ orderId: "second", provider: "RAY" })], "u", "", { rayMonitorOnly: true });
    expect(db.patch.mock.calls[0][0].map(row => row.order_id)).toEqual(["second"]);
    expect(db.write).not.toHaveBeenCalled(); expect(execution).not.toHaveBeenCalled();
    db.read.mockResolvedValue([{ order_id: "order", provider: "RAY", status: "Win", raw: {} }]);
    await saveOrder(7, [order({ provider: "RAY" })], "u", "", { rayMonitorOnly: true });
    expect(db.patch).toHaveBeenLastCalledWith([]);
  });

  it("keeps changmen origin through external sync and skips stale PM pending updates", async () => {
    db.read.mockResolvedValue([{ order_id: "order", provider: "Polymarket", status: "None", raw: { pmOrigin: "changmen", pmShares: 2, pmSide: "buy" } }]);
    await saveOrder(7, [order({ provider: "Polymarket", pmOrigin: "external", pmShares: 2 })], "u");
    expect(db.write.mock.calls[0][0][0].raw.pmOrigin).toBe("changmen");
    db.write.mockClear();
    const snapshot = { orderId: "order", accountId: 7, makerAmount: "10000000", stakeUsdc: 10, submittedAt: at };
    expect(await saveOrder(7, [order({ provider: "Polymarket", status: "pending", pmSubmission: snapshot })], "u")).toBe(true);
    expect(db.write).not.toHaveBeenCalled();
  });

  it("routes a verified GTC batch through execution persistence without inventing identity from JSON", async () => {
    const verified = order({ provider: "Polymarket", pmSide: "buy", pmGtcExecutionId: "forged" });
    verifyOrderExecution(verified, "verified");
    await saveOrder(7, [verified], "u");
    expect(execution.mock.calls[0][0][0].raw.pmGtcExecutionId).toBe("verified");
    expect(db.write).not.toHaveBeenCalled();
    execution.mockClear();
    await saveOrder(7, [order({ provider: "Polymarket", pmGtcExecutionId: "forged" })], "u");
    expect(execution).not.toHaveBeenCalled();
    expect(db.write.mock.calls[0][0][0].raw).not.toHaveProperty("pmGtcExecutionId");
  });

  it("propagates write failures and malformed item failures instead of converting them to success", async () => {
    const failure = Error("write"); db.write.mockRejectedValue(failure);
    await expect(saveOrder(7, [order()], "u")).rejects.toBe(failure);
    db.read.mockClear();
    await expect(saveOrder(7, [null], "u")).rejects.toThrow(TypeError);
    expect(db.read).not.toHaveBeenCalled();
  });

  it("preserves market identity priority and strips events only for the matching venue sell side", () => {
    const market = Object.freeze({ matchId: 1, betId: 2, round: 0, game: "DOTA2", matchTitle: "A vs B", betName: "全场" });
    const incoming = Object.freeze({ provider: "PredictFun", pfSide: "buy", pmSide: "sell", clientMarket: { ...market, matchId: 3 }, sells: [{ id: "s" }] });
    const result = mergeOrderLogicalSave(null, { clientMarket: market }, incoming);
    expect(result.raw.clientMarket).toEqual(market);
    expect(result.raw.positionEvents.sells).toHaveLength(1);
    expect(mergeOrderLogicalSave(null, {}, { ...incoming, pfSide: "sell" }).raw).not.toHaveProperty("positionEvents");
  });

  it("keeps no-player-ID list identity and lets the last duplicate player row fill display fields", async () => {
    const empty = Object.freeze([{ PlayerID: 0 }]);
    expect(await attach(empty)).toBe(empty); expect(db.players).not.toHaveBeenCalled();
    db.players.mockResolvedValue([{ id: 7, playerName: "first" }, { id: 7, playerName: " last ", platformName: " platform ", deletedAt: 0, accountData: [] }]);
    const original = Object.freeze({ PlayerID: 7, Player: Object.freeze({ Status: "custom" }) });
    const result = await attach([original]);
    expect(result[0]).toMatchObject({ Player: { UserName: "last", Platform: "platform", Status: "custom" }, PlayerDeleted: true });
    expect(result[0]).not.toBe(original); expect(original.Player).toEqual({ Status: "custom" });
  });

  it("keeps date read arguments and page coercions without integer rounding or DB total reuse", async () => {
    db.date.mockResolvedValue([{ provider: "OB", order_id: "order", link: 7, create_at: at, raw: {} }]);
    expect((await listByDate("", " u "))[0].OrderID).toBe("order");
    expect(db.date).toHaveBeenCalledWith("2026-10-20", " u ");
    expect(await listByDatePage("2026-10-20", "u", "2.5", 0)).toEqual({ list: [], total: 0 });
    expect(db.page).toHaveBeenCalledWith("2026-10-20", "u", 2.5, 1024);
    await listByDatePage("2026-10-20", "u", -2, -3);
    expect(db.page).toHaveBeenLastCalledWith("2026-10-20", "u", 1, 1);
  });

  it("keeps full per-player projections and passes the same options object through", async () => {
    const options = Object.freeze({ retained: true });
    db.player.mockResolvedValue([{ provider: "PredictFun", raw: { pfFeeUsdt: 2 } }]);
    expect((await listByPlayer("7", " u ", options))[0].PfFeeUsdt).toBe(2);
    expect(db.player).toHaveBeenCalledWith("7", " u ", options);
    expect(db.players).not.toHaveBeenCalled();
  });

  it("parses bind aliases without trimming and allows infinite numeric values through the current parser", () => {
    expect(parseOrderBindRow({ orderId: "", OrderID: "fallback", playerId: 0, PlayerID: 9, linkId: Infinity, LinkID: 8, Provider: "", provider: "OB" })).toEqual({ orderId: "", playerId: 0, linkId: Infinity, provider: "" });
    expect(parseOrderBindRow({ OrderID: " order ", LinkID: "7", Provider: " OB " })).toMatchObject({ orderId: " order ", linkId: 7, provider: " OB " });
  });

  it("binds sequentially, continues after false, and skips invalid market identity before a write", async () => {
    const trace = []; db.bind.mockImplementation(async (...args) => { trace.push(args[0]); return args[0] !== "first"; });
    const result = await saveOrderBind([{ OrderID: "first", LinkID: 1 }, { OrderID: "invalid", LinkID: 2, ClientMarket: {} }, { OrderID: "last", LinkID: 3 }, { OrderID: "skip", LinkID: 0 }], "u");
    expect(result).toBe(false); expect(trace).toEqual(["first", "last"]);
    expect(db.bind.mock.calls[1]).toEqual(["last", "u", 3, { playerId: 0, provider: "" }]);
  });

  it("stops bind iteration on thrown failures and preserves rebind result identity", async () => {
    const failure = Error("bind"); db.bind.mockRejectedValue(failure);
    await expect(saveOrderBind([{ OrderID: "first", LinkID: 1 }, { OrderID: "last", LinkID: 2 }], "u")).rejects.toBe(failure);
    expect(db.bind).toHaveBeenCalledOnce();
    const result = Object.freeze({ ok: false, msg: "retained" }); db.rebind.mockResolvedValue(result);
    expect(await rebindOrderLink(" u ", " order ", "7")).toBe(result);
    expect(db.rebind).toHaveBeenCalledWith(" u ", " order ", "7");
  });

  it("starts rank source reads concurrently and preserves exact Reject and Pending exclusions", async () => {
    const trace = [];
    db.rank.mockImplementation(async () => { trace.push("orders"); return [{ user_id: "u", order_id: "a", provider: "OB", link: 0, create_at: at, money: 1, bet_money: 2, status: "reject", raw: {} }, { user_id: "u", order_id: "b", provider: "OB", link: 0, create_at: at, money: 99, status: "Reject", raw: {} }]; });
    db.profiles.mockImplementation(async () => { trace.push("profiles"); return [{ id: "u", user_name: "name" }]; });
    const result = await listUserProfitRank("2026-10-20");
    expect(trace).toEqual(["orders", "profiles"]);
    expect(result).toMatchObject([{ UserName: "name", Money: 1, BetMoney: 2, Count: 1, Date: "2026-10-20" }]);
  });

  it("retains bind validation shortcuts and explicit false write results", async () => {
    expect(await saveOrderBind([], "u")).toBe(true);
    expect(await saveOrderBind([], "")).toBe(false);
    expect(await saveOrderBind(null, "u")).toBe(false);
    db.write.mockResolvedValue(false);
    expect(await saveOrder(7, [order()], "u")).toBe(false);
  });
});
