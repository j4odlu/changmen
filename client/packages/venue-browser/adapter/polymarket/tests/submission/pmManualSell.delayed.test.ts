import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccount } from "@changmen/client-core/models/platformAccount";
import { confirmPolymarketManualSellDelayedFill } from "../../../../polymarket/submission/pmManualSell";
const io = vi.hoisted(() => ({
  order: vi.fn(), settle: vi.fn(), register: vi.fn(), watch: vi.fn(), cash: vi.fn(), delay: vi.fn(),
}));
vi.mock("../../../../polymarket/orders/confirmation/orderSellCash", () => ({ readPolymarketSellCash: io.cash }));
vi.mock("../../../../polymarket/orders/pmClientApi", () => ({ pmGetOrder: io.order }));
vi.mock("../../../../polymarket/fok/settlementJob", () => ({ startPolymarketSettlementJob: io.settle }));
vi.mock("../../../../polymarket/realtime/userWs", () => ({
  registerPolymarketOrderWatch: io.register, readPolymarketOrderWatch: io.watch, clearPolymarketOrderWatch: vi.fn(),
}));
vi.mock("../../../../polymarket/orders/confirmation/marketDelay", async original => ({
  ...await original<typeof import("../../../../polymarket/orders/confirmation/marketDelay")>(),
  fetchPolymarketMarketSecondsDelay: io.delay,
}));

const account = { accountId: 1, provider: "Polymarket", gateway: "", token: "{}" } as PlatformAccount;
const sale = { account, sellOrderId: "0xsell", conditionId: "0xcond", postResponse: null };
const cash = { sharesSold: 10, proceedsUsdc: 5.4, fillPrice: .55 };
describe("confirmPolymarketManualSellDelayedFill", () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.resetAllMocks();
    io.delay.mockResolvedValue({ secondsDelay: 3, fromMarket: true });
    io.cash.mockResolvedValue(cash);
  });
  afterEach(() => {
    expect(vi.getTimerCount()).toBe(0); vi.useRealTimers();
    expect(io.order).not.toHaveBeenCalled();
    expect(io.settle).not.toHaveBeenCalled();
  });
  it("checks the sell ID immediately and waits for market delay only if trades are not indexed", async () => {
    io.cash.mockResolvedValueOnce("empty");
    const result = confirmPolymarketManualSellDelayedFill({ ...sale, postResponse: {} });
    await vi.advanceTimersByTimeAsync(2999);
    expect(io.delay).toHaveBeenCalledWith("0xcond");
    expect(io.register).toHaveBeenCalledWith(account, "0xsell", expect.objectContaining({ conditionId: "0xcond", submittedOrderType: "FOK" }));
    expect(io.cash).toHaveBeenCalledExactlyOnceWith(account, "0xsell", 0, undefined, "0xcond");
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ sharesSold: 10, proceedsUsdc: 5.4 });
    expect(io.cash).toHaveBeenCalledTimes(2);
  });
  it("uses a single trade query on a historical retry with no POST", async () => {
    expect(await confirmPolymarketManualSellDelayedFill(sale)).toEqual({ sharesSold: 10, proceedsUsdc: 5.4 });
    expect(io.delay).not.toHaveBeenCalled();
    expect(io.cash).toHaveBeenCalledOnce();
  });
  it("throws on a confirmed zero-fill cancellation without writing a close", async () => {
    io.watch.mockReturnValue({ outcome: "unfilled", row: { status: "CANCELED", size_matched: "0" } });
    io.cash.mockResolvedValue("empty");
    await expect(confirmPolymarketManualSellDelayedFill(sale)).rejects.toThrow(/未成交/);
  });
  it("can match a sell ID without registering a market watch when the market is absent", async () => {
    expect(await confirmPolymarketManualSellDelayedFill({ ...sale, conditionId: "" })).toEqual({ sharesSold: 10, proceedsUsdc: 5.4 });
    expect(io.delay).not.toHaveBeenCalled();
    expect(io.register).not.toHaveBeenCalled();
  });
  it("stops foreground polling without treating a missing trade as a cancellation", async () => {
    io.cash.mockResolvedValue("empty");
    const result = expect(confirmPolymarketManualSellDelayedFill({ ...sale, postResponse: {} })).rejects.toThrow(/待场馆确认/);
    await vi.runAllTimersAsync();
    await result;
    expect(io.cash).toHaveBeenCalledTimes(3);
  });
});
