import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ElMessage } from "element-plus";
import type { PlatformAccount } from "@/models/platformAccount";
import type { OrderRow } from "@/types/order";

const mocks = vi.hoisted(() => ({
  save: vi.fn(), gtcSave: vi.fn(), final: vi.fn(), sell: vi.fn(), finish: vi.fn(), confirm: vi.fn(),
  scope: "user-one-wallet-one", session: "session-one", removed: false,
  orders: new Map<number, OrderRow[]>(), fetch: vi.fn(), parents: vi.fn(), attempts: vi.fn(),
  account: { accountId: 9, provider: "Polymarket", token: "{}" } as PlatformAccount,
}));
vi.mock("@/api/order", () => ({ saveOrders: mocks.save }));
vi.mock("@/api/chat", () => ({ getPmSellParents: mocks.parents }));
vi.mock("@/orderModes/gtc/ordersApi", () => ({ saveOrders: mocks.gtcSave }));
vi.mock("@/shared/orderLink", () => ({ groupOrdersByEffectiveLink: (rows: OrderRow[]) => new Map([[11, rows]]) }));
vi.mock("@/shared/pmOrderDisplay", () => ({ formatPolymarketApiDecimal: String }));
vi.mock("@/api/client", () => ({ getAuthSessionVersion: () => mocks.session, isAuthSessionCurrent: (v: string) => v === mocks.session }));
vi.mock("element-plus", () => ({ ElMessage: { error: vi.fn(), warning: vi.fn(), success: vi.fn() }, ElMessageBox: { confirm: mocks.confirm } }));
vi.mock("@/stores/accountStore", () => ({ useAccountStore: () => ({ accounts: [mocks.account], findAccount: () => mocks.removed ? undefined : mocks.account }) }));
vi.mock("@/stores/orderStore", () => ({ useOrderStore: () => ({ get orders() { return mocks.orders; }, set orders(v) { mocks.orders = v; }, fetchOrders: mocks.fetch, orderDate: "2027-01-02" }) }));
vi.mock("@changmen/venue-browser/polymarket", () => ({
  awaitPolymarketManualSellFinalOutcome: mocks.final, sellPolymarketBuyPosition: mocks.sell,
  finishPmSubmitAttempt: mocks.finish, pmAccountSubmitAttempts: mocks.attempts, pmSubmitScope: () => mocks.scope,
  resolvePmRemainingShares: (row: OrderRow) => Number(row.PmShares) - Number(row.PmAttributedSellShares || 0),
  hasOpenPolymarketPosition: () => true,
}));
const row = { OrderID: "buy-one", PlayerID: 9, Type: "Polymarket", Link: 11,
  PmTokenId: "123", PmShares: 10, PmSellState: "open", BetMoney: 67, Money: 0 } as OrderRow;
const patch = [{ provider: "Polymarket", orderId: "buy-one", pmSide: "buy", pmSellState: "closed",
  pmAttributedSellShares: 10, pmStakeUsdc: 0, money: 13.4, pmRealizedPnlUsdc: 2, pmSellProceeds: 12,
  pmLastSellOrderId: "sell-one" }];

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers(); sessionStorage.clear();
  mocks.scope = "user-one-wallet-one"; mocks.session = "session-one"; mocks.removed = false;
  mocks.attempts.mockReset().mockReturnValue([]);
  mocks.parents.mockReset().mockResolvedValue([]);
  mocks.save.mockReset().mockResolvedValue(undefined);
  mocks.gtcSave.mockReset().mockResolvedValue(undefined);
  mocks.confirm.mockReset().mockResolvedValue(undefined);
  mocks.orders = new Map([[11, [{ ...row }]]]);
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

test.each(["session", "wallet"])("a %s switch while the confirmation dialog is open blocks submission", async scenario => {
  const api = await import("./pmManualSell");
  mocks.confirm.mockImplementationOnce(async () => {
    if (scenario === "session") mocks.session = "new";
    else mocks.scope = "new";
  });
  expect(await api.confirmAndSellPmBuyOrder(row)).toBe(false);
  expect(mocks.sell).not.toHaveBeenCalled();
  expect(api.isPmManualSellInFlight(row.OrderID)).toBe(false);
});

test("failed accounting survives reload despite optimistic closed display and replays the exact patch", async () => {
  mocks.save.mockRejectedValue(new Error("DB unavailable"));
  mocks.sell.mockImplementation(async ({ onSubmitted }) => {
    onSubmitted({ sellOrderId: "sell-one", fallbackPrice: 0.6, sharesWanted: 10 });
    return { ok: true, ordersToSave: patch, sharesSold: 10 };
  });
  let api = await import("./pmManualSell");
  await api.confirmAndSellPmBuyOrder(row);
  expect(mocks.save).toHaveBeenCalledTimes(2);
  expect(mocks.gtcSave).not.toHaveBeenCalled();
  expect(ElMessage.error).toHaveBeenCalledWith("链上已平仓，但订单落库失败：DB unavailable。已按已平仓展示，请稍后刷新。");
  expect(api.isPmManualSellClosing("buy-one")).toBe(true);
  expect([...mocks.orders.values()].flat().find(r => r.OrderID === "buy-one")?.PmSellState).toBe("closed");
  expect(mocks.finish).not.toHaveBeenCalled();
  vi.resetModules(); api = await import("./pmManualSell");
  mocks.save.mockResolvedValue(undefined);
  await api.resumePmManualSellClosings();
  expect(mocks.save).toHaveBeenLastCalledWith(mocks.account, patch);
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.finish).toHaveBeenCalledWith(mocks.account, "sell-one");
  expect(api.isPmManualSellClosing("buy-one")).toBe(false);
});

test("an ordinary PM sale keeps the direct save path and its original retry payload", async () => {
  mocks.save.mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValue(undefined);
  mocks.sell.mockImplementation(async ({ onSubmitted }) => {
    onSubmitted({ sellOrderId: "sell-one", fallbackPrice: 0.6, sharesWanted: 10 });
    return { ok: true, ordersToSave: patch, sharesSold: 10 };
  });
  const api = await import("./pmManualSell");
  await api.confirmAndSellPmBuyOrder(row);
  expect(mocks.save.mock.calls).toEqual([[mocks.account, patch], [mocks.account, patch]]);
  expect(mocks.gtcSave).not.toHaveBeenCalled();
  expect(ElMessage.error).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(false);
});

test("changing wallet preserves the old closing without querying or releasing its journal", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  expect(api.pendingPmSellId(row)).toBe("sell-one");
  mocks.scope = "user-one-wallet-two";
  expect(api.pendingPmSellId(row)).toBe("");
  await api.resumePmManualSellClosings();
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(true);
});

test("cash-pending FOK keeps the sell locked through resume and saves only the later complete patch", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  mocks.final.mockResolvedValueOnce({ outcome: "pending", sellOrderId: "sell-one", reason: "完整成交金额仍待场馆确认" });
  await api.resumePmManualSellClosings();
  expect(api.isPmManualSellClosing("buy-one")).toBe(true);
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.finish).not.toHaveBeenCalled(); expect(mocks.sell).not.toHaveBeenCalled();
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: patch }); mocks.save.mockResolvedValue(undefined);
  await api.resumePmManualSellClosings();
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, patch);
  expect(mocks.finish).toHaveBeenCalledWith(mocks.account, "sell-one"); expect(api.isPmManualSellClosing("buy-one")).toBe(false);
  expect(mocks.sell).not.toHaveBeenCalled();
});

test("an automatic sell retries without a list refresh, only after its foreground save has ended", async () => {
  const api = await import("./pmManualSell");
  const locks = await import("@/extensions/arbBet/arbAutoSellLock");
  expect(locks.beginArbAutoSell("buy-one")).toBe(true);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: patch });
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  try {
    await api.resumePmManualSellClosings();
    await vi.advanceTimersByTimeAsync(5000);
    expect(mocks.final).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  }
  finally {
    locks.endArbAutoSell("buy-one");
  }
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocks.final).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sellOrderId: "sell-one" }));
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, patch);
  expect(mocks.sell).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(false);
});

test("a session switch while confirming cannot save the old result under the new session", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  mocks.final.mockImplementation(async () => {
    mocks.session = "session-two";
    return { outcome: "filled", ordersToSave: patch };
  });
  await api.resumePmManualSellClosings();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(true);
});

test.each([true, false])("only the exact sell accounting event releases a restored partial closing: %s", async (sameSell) => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  mocks.orders = new Map([[11, [{ ...row, PmAttributedSellShares: sameSell ? 3 : 10,
    PmSellState: sameSell ? "partial" : "closed", PmLastSellOrderId: sameSell ? "sell-one" : "another-sell" }]]]);
  await api.resumePmManualSellClosings();
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.finish).toHaveBeenCalledTimes(sameSell ? 1 : 0);
  expect(api.isPmManualSellClosing("buy-one")).toBe(!sameSell);
});

test("a GTC manual sale uses its own cash reconciliation and retains the execution identity", async () => {
  mocks.gtcSave.mockResolvedValue(undefined);
  mocks.sell.mockImplementation(async ({ onSubmitted }) => {
    onSubmitted({ sellOrderId: "sell-one", fallbackPrice: 0.6, sharesWanted: 10 });
    return { ok: true, ordersToSave: patch, sharesSold: 10 };
  });
  const api = await import("./pmManualSell");
  await api.confirmAndSellPmBuyOrder({ ...row, PmGtcExecutionId: "own-gtc" });
  expect(mocks.gtcSave).toHaveBeenCalledWith(mocks.account, patch.map(item => ({ ...item, pmGtcExecutionId: "own-gtc" })));
  expect(mocks.save).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(false);
});

test("missing GTC net cash keeps the original sell pending and retries without falling through to FOK", async () => {
  mocks.gtcSave.mockRejectedValue(new Error("GTC 原卖单净回款待核实"));
  mocks.sell.mockImplementation(async ({ onSubmitted }) => {
    onSubmitted({ sellOrderId: "sell-one", fallbackPrice: 0.6, sharesWanted: 10 });
    return { ok: true, ordersToSave: patch, sharesSold: 10 };
  });
  const api = await import("./pmManualSell");
  await api.confirmAndSellPmBuyOrder({ ...row, PmGtcExecutionId: "own-gtc" });
  expect(mocks.gtcSave).toHaveBeenCalledTimes(2);
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.finish).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing("buy-one")).toBe(true);
  expect(ElMessage.warning).toHaveBeenCalledWith(expect.stringContaining("成交确认、净回款核对或订单保存尚未完成"));
  expect(ElMessage.warning).toHaveBeenCalledWith(expect.stringContaining("自动重试，请勿重复卖出"));
  expect(ElMessage.error).not.toHaveBeenCalled();
});

test("retries the same pending sell after a lookup error without resubmitting", async () => {
  const api = await import("./pmManualSell");
  mocks.sell.mockResolvedValueOnce({ pending: true, sellOrderId: "sell-one" });
  mocks.final.mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce({ outcome: "filled", ordersToSave: patch });
  mocks.save.mockResolvedValue(undefined);
  await api.confirmAndSellPmBuyOrder(row);
  await vi.advanceTimersByTimeAsync(5000);
  expect(api.pendingPmSellId(row)).toBe("sell-one");
  expect(api.canManualSellPmBuy(row)).toBe(false);
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocks.final.mock.calls.map(([request]) => request.sellOrderId)).toEqual(["sell-one", "sell-one"]);
  expect(mocks.sell).toHaveBeenCalledOnce();
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, patch);
  expect(api.pendingPmSellId(row)).toBe("");
});

const oldBuyId = "0x" + "a".repeat(64);
const oldSellId = "0x" + "b".repeat(64);
const oldBuy = { ...row, OrderID: oldBuyId, CreateAt: Date.UTC(2026, 11, 25) };
const oldAttempt = { side: "SELL", sellRecovery: "trades", parentBuyId: oldBuyId, acceptedOrderId: oldSellId,
  makerAmount: "10000000", takerAmount: "5000000", orderHash: "0x" + "c".repeat(64) };
const oldPatch = [{ ...patch[0], orderId: oldBuyId, pmLastSellOrderId: oldSellId },
  { provider: "Polymarket", pmSide: "sell", orderId: oldSellId, pmBuyOrderId: oldBuyId }];

test.each(["id", "waiting", "unsaved"])("a pre-upgrade closing stays locked without looking up or saving its sale (%s)", async kind => {
  const closing = kind === "id" ? oldSellId : {
    pmScope: mocks.scope, accountId: 9, sellOrderId: oldSellId, at: Date.now(),
    ordersToSave: kind === "unsaved" ? oldPatch : undefined,
  };
  const original = JSON.stringify({ [oldBuyId]: closing });
  sessionStorage.setItem("pmManualSell.closing", original);
  const api = await import("./pmManualSell");
  mocks.orders = new Map([[11, [oldBuy]]]);
  mocks.parents.mockResolvedValue([oldBuy]);
  await api.resumePmManualSellClosings();
  expect(api.canManualSellPmBuy(oldBuy)).toBe(false);
  expect(mocks.parents).not.toHaveBeenCalled();
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.gtcSave).not.toHaveBeenCalled();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("pmManualSell.closing")).toBe(original);
});

test("a new sell on a different holding recovers without replaying an old unsaved sale in the same browser", async () => {
  const legacy = { pmScope: mocks.scope, accountId: 9, sellOrderId: oldSellId, at: Date.now(), ordersToSave: oldPatch };
  sessionStorage.setItem("pmManualSell.closing", JSON.stringify({ [oldBuyId]: legacy }));
  const api = await import("./pmManualSell");
  mocks.orders = new Map([[11, [oldBuy, row]]]);
  mocks.attempts.mockReturnValue([{ ...oldAttempt, sellRecovery: undefined }]);
  api.trackPmManualSellClosing("buy-one", { sellOrderId: "sell-one" }, mocks.account);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: patch });
  await api.resumePmManualSellClosings();
  await api.resumePmManualSellClosings();
  expect(mocks.final).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sellOrderId: "sell-one" }));
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, patch);
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, "sell-one");
  expect(mocks.parents).not.toHaveBeenCalled();
  expect(JSON.parse(sessionStorage.getItem("pmManualSell.closing")!)).toEqual({ [oldBuyId]: legacy });
});

test("a refresh between dispatch and acknowledgement leaves the active sell in charge", async () => {
  const api = await import("./pmManualSell");
  mocks.orders = new Map([[11, [oldBuy]]]);
  mocks.sell.mockImplementationOnce(async ({ onSubmitted }) => {
    mocks.attempts.mockReturnValue([{ ...oldAttempt, acceptedOrderId: undefined, state: "dispatching" }]);
    await api.resumePmManualSellClosings();
    mocks.attempts.mockReturnValue([oldAttempt]);
    onSubmitted({ sellOrderId: oldSellId, sharesWanted: 10 });
    return { ok: true, ordersToSave: oldPatch, sharesSold: 10 };
  });
  expect(await api.confirmAndSellPmBuyOrder(oldBuy)).toBe(true);
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, oldPatch);
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, oldSellId);
  expect(mocks.final).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(false);
});

test.each([false, true])("a mixed-case buy keeps the retry patch after a failed save, GTC=%s", async gtc => {
  const api = await import("./pmManualSell");
  const mixedBuy = { ...oldBuy, OrderID: oldBuyId.toUpperCase(), PmGtcExecutionId: gtc ? "gtc-one" : undefined };
  mocks.orders = new Map([[11, [mixedBuy]]]);
  const persist = gtc ? mocks.gtcSave : mocks.save;
  persist.mockRejectedValue(new Error("timeout"));
  mocks.sell.mockImplementationOnce(async ({ onSubmitted }) => {
    onSubmitted({ sellOrderId: oldSellId, sharesWanted: 10 });
    return { ok: true, ordersToSave: oldPatch, sharesSold: 10 };
  });
  await api.confirmAndSellPmBuyOrder(mixedBuy);
  expect(JSON.parse(sessionStorage.getItem("pmManualSell.closing")!)[oldBuyId].ordersToSave).toEqual(oldPatch);
  expect(api.pendingPmSellId(mixedBuy)).toBe(oldSellId);
  expect(mocks.finish).not.toHaveBeenCalled();
});

test("a case difference in PM hashes cannot reopen the sell button during recovery", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing(oldBuyId.toUpperCase(), { sellOrderId: oldSellId }, mocks.account);
  expect(api.canManualSellPmBuy(oldBuy)).toBe(false);
  expect(api.pendingPmSellId(oldBuy)).toBe(oldSellId);
  api.clearPmManualSellClosing(oldBuyId);
  expect(api.isPmManualSellClosing(oldBuyId.toUpperCase())).toBe(false);
});

test.each(["removed", "replaced", "late-save", "late-error"])("stale confirmations cannot save or release another closing (%s)", async scenario => {
  const api = await import("./pmManualSell");
  const replace = () => api.trackPmManualSellClosing(oldBuyId, { sellOrderId: "later-sell" }, mocks.account);
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  mocks.parents.mockResolvedValue([oldBuy]);
  mocks.final.mockImplementationOnce(async () => {
    if (scenario === "removed") mocks.removed = true;
    if (scenario === "replaced") replace();
    return { outcome: "filled", ordersToSave: oldPatch };
  });
  mocks.save.mockImplementation(async () => {
    if (scenario.startsWith("late-")) replace();
    if (scenario === "late-error") throw Error("timeout");
  });
  await api.resumePmManualSellClosings();
  expect(mocks.save).toHaveBeenCalledTimes(scenario.startsWith("late-") ? 1 : 0);
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(true);
  if (scenario !== "removed") expect(api.pendingPmSellId(oldBuy)).toBe("later-sell");
});

test("a browser restart restores a prior-day sell from its submission journal without a second POST", async () => {
  const api = await import("./pmManualSell");
  mocks.attempts.mockReturnValue([oldAttempt]);
  mocks.parents.mockResolvedValue([oldBuy]);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: oldPatch });
  mocks.save.mockResolvedValue(undefined);
  await api.resumePmManualSellClosings();
  expect(mocks.parents).toHaveBeenCalledExactlyOnceWith(9, [oldBuyId]);
  expect(mocks.final).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    account: mocks.account, sellOrderId: oldSellId, buyRow: oldBuy, sharesWanted: 10,
  }));
  expect(mocks.sell).not.toHaveBeenCalled();
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith(mocks.account, oldPatch);
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, oldSellId);
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(false);
  expect(mocks.fetch).toHaveBeenCalledWith("2027-01-02");
});

test("batches old parents, skips recorded sells and preserves a different sell's lock", async () => {
  const api = await import("./pmManualSell");
  const second = "0x" + "e".repeat(64);
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  api.trackPmManualSellClosing(second, { sellOrderId: "other" }, mocks.account);
  mocks.parents.mockResolvedValue([{ ...oldBuy, PositionEvents: { sells: [{ id: oldSellId }] } },
    { ...oldBuy, OrderID: second, PmSellState: "closed", PmLastSellOrderId: "different" }]);
  await api.resumePmManualSellClosings();
  expect(mocks.parents).toHaveBeenCalledExactlyOnceWith(9, [oldBuyId, second]);
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, oldSellId);
  expect(api.isPmManualSellClosing(second)).toBe(true);
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});

test.each(["session", "wallet", "account", "order", "side", "provider", "missing"])("rejects a stale or mismatched old parent (%s)", async scenario => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  mocks.parents.mockImplementation(async () => {
    if (scenario === "session") mocks.session = "new";
    if (scenario === "wallet") mocks.scope = "new";
    if (scenario === "missing") return [];
    return [{ ...oldBuy, PlayerID: scenario === "account" ? 42 : 9, Type: scenario === "provider" ? "RAY" : "Polymarket",
      OrderID: scenario === "order" ? "other" : oldBuyId, PmSide: scenario === "side" ? "sell" : "buy" }];
  });
  await api.resumePmManualSellClosings();
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(true);
  expect(mocks.final).not.toHaveBeenCalled();
  expect(mocks.finish).not.toHaveBeenCalled();
  expect(mocks.save).not.toHaveBeenCalled();
});

test("retries a history read and failed save without inserting the old trade into the selected day", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  mocks.parents.mockRejectedValueOnce(Error("offline")).mockResolvedValue([oldBuy]);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: oldPatch });
  mocks.save.mockRejectedValueOnce(Error("db")).mockRejectedValueOnce(Error("db")).mockResolvedValue(undefined);
  await api.resumePmManualSellClosings();
  expect(mocks.final).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5000);
  expect([...mocks.orders.values()].flat()).toEqual([row]);
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(true);
  expect(mocks.save).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocks.save).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocks.final).toHaveBeenCalledOnce();
  expect(mocks.save).toHaveBeenCalledTimes(3);
  expect(mocks.parents).toHaveBeenCalledTimes(4);
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, oldSellId);
  expect(mocks.sell).not.toHaveBeenCalled();
});

test.each(["hidden", "visible", "another-sell"])("rechecks the server before replaying a lost save acknowledgement (%s)", async scenario => {
  const api = await import("./pmManualSell");
  if (scenario === "visible") mocks.orders = new Map([[11, [{ ...oldBuy }]]]);
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  mocks.parents.mockResolvedValue([oldBuy]);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: oldPatch });
  mocks.save.mockRejectedValueOnce(Error("timeout"));
  await api.resumePmManualSellClosings();
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(true);
  mocks.parents.mockResolvedValue([{ ...oldBuy, PmSellState: "closed", PmLastSellOrderId: "newer-sale",
    PositionEvents: { sells: scenario === "another-sell" ? [] : [{ id: oldSellId }] } }]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(mocks.parents).toHaveBeenLastCalledWith(9, [oldBuyId]);
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.final).toHaveBeenCalledOnce();
  expect(mocks.finish).toHaveBeenCalledTimes(scenario === "another-sell" ? 0 : 1);
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(scenario === "another-sell");
  expect(mocks.sell).not.toHaveBeenCalled();
});

test("retries a historical GTC sell through GTC reconciliation only, with the original execution ID", async () => {
  const api = await import("./pmManualSell");
  api.trackPmManualSellClosing(oldBuyId, { sellOrderId: oldSellId }, mocks.account);
  mocks.parents.mockResolvedValue([{ ...oldBuy, PmGtcExecutionId: "execution" }]);
  mocks.final.mockResolvedValueOnce({ outcome: "filled", ordersToSave: oldPatch });
  mocks.gtcSave.mockRejectedValueOnce(Error("cash pending"));
  await api.resumePmManualSellClosings();
  expect(mocks.gtcSave).toHaveBeenCalledTimes(1);
  expect(api.isPmManualSellClosing(oldBuyId)).toBe(true);
  await vi.advanceTimersByTimeAsync(5000);
  const withIdentity = oldPatch.map(order => ({ ...order, pmGtcExecutionId: "execution" }));
  expect(mocks.gtcSave.mock.calls).toEqual([[mocks.account, withIdentity], [mocks.account, withIdentity]]);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.final).toHaveBeenCalledOnce();
  expect(mocks.finish).toHaveBeenCalledExactlyOnceWith(mocks.account, oldSellId);
});
