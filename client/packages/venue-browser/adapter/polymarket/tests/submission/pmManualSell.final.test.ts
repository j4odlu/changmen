import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccount } from "@changmen/client-core/models/platformAccount";
import { readPolymarketSellCash } from "../../../../polymarket/orders/confirmation/orderSellCash";
import { awaitPolymarketManualSellFinalOutcome } from "../../../../polymarket/submission/pmManualSell";
const io = vi.hoisted(() => ({ watch: vi.fn(), order: vi.fn(), settle: vi.fn(), clear: vi.fn() }));
vi.mock("../../../../polymarket/orders/confirmation/orderSellCash", () => ({ readPolymarketSellCash: vi.fn() }));
vi.mock("../../../../polymarket/realtime/userWs", () => ({ readPolymarketOrderWatch: io.watch, clearPolymarketOrderWatch: io.clear }));
vi.mock("../../../../polymarket/fok/settlementJob", () => ({ startPolymarketSettlementJob: io.settle }));
vi.mock("../../../../polymarket/orders/pmClientApi", () => ({ pmGetOrder: io.order }));

function account(): PlatformAccount {
  return { accountId: 9, provider: "Polymarket", gateway: "", token: "{}" } as PlatformAccount;
}

const buy = {
  provider: "Polymarket" as const,
  orderId: "0xbuy",
  odds: 2,
  createAt: 1,
  betMoney: 100,
  reward: 0,
  money: 0,
  status: "none" as const,
  match: "A vs B",
  bet: "ml",
  item: "A",
  pmShares: 10,
  pmFillPrice: 0.5,
  pmStakeUsdc: 5,
  pmTokenId: "tok",
  pmConditionId: "0xc",
  pmSide: "buy" as const,
  pmSellState: "open" as const,
};

describe("awaitPolymarketManualSellFinalOutcome", () => {
  beforeEach(() => {
    vi.mocked(readPolymarketSellCash).mockReset().mockResolvedValue({ sharesSold: 10, proceedsUsdc: 5.4, fillPrice: .55 });
    io.watch.mockReset().mockReturnValue(null);
    io.order.mockReset(); io.settle.mockReset(); io.clear.mockReset();
  });

  it("uses net cash after a full POST receipt, preserving the gross execution price", async () => {
    const out = await awaitPolymarketManualSellFinalOutcome({
      account: account(),
      buyRow: buy,
      sellOrderId: "0xs",
      postResponse: { makingAmount: "10000000", takingAmount: "5500000" },
      sharesWanted: 10,
    });
    expect(out.outcome).toBe("filled");
    if (out.outcome === "filled") {
      expect(out.sharesSold).toBe(10);
      expect(out.proceedsUsdc).toBe(5.4);
      expect(out.fillPrice).toBe(.55);
      expect(out.ordersToSave[0]).toMatchObject({ pmSellProceeds: 5.4, pmRealizedPnlUsdc: .4 });
      expect(out.ordersToSave[1]).toMatchObject({ pmFillPrice: .55, pmRealizedPnlUsdc: .4 });
      expect(out.ordersToSave.length).toBe(2);
    }
    expect(io.settle).not.toHaveBeenCalled();
    expect(io.order).not.toHaveBeenCalled();
    expect(readPolymarketSellCash).toHaveBeenCalledWith(expect.anything(), "0xs", 10, "tok", "0xc");
  });

  it.each([null, new Error("activity unavailable")])("a full POST without net cash stays pending: %s", async cash => {
    if (cash instanceof Error) vi.mocked(readPolymarketSellCash).mockRejectedValueOnce(cash);
    else vi.mocked(readPolymarketSellCash).mockResolvedValueOnce(cash);
    const out = await awaitPolymarketManualSellFinalOutcome({ account: account(), buyRow: buy, sellOrderId: "same-sell",
      postResponse: { makingAmount: "10000000", takingAmount: "5500000" } });
    expect(out).toMatchObject({ outcome: "pending", sellOrderId: "same-sell", reason: expect.stringContaining("净回款") });
    expect(out).not.toHaveProperty("ordersToSave");
  });

  const canceled = { outcome: "unfilled", row: { status: "CANCELED", size_matched: "0" } };
  it("releases a seller only on an explicit zero-fill cancellation and a complete empty trade query", async () => {
    io.watch.mockReturnValue(canceled);
    vi.mocked(readPolymarketSellCash).mockResolvedValue("empty");
    const out = await awaitPolymarketManualSellFinalOutcome({ account: account(), buyRow: buy, sellOrderId: "0xu" });
    expect(out).toEqual({ outcome: "unfilled", sellOrderId: "0xu", reason: "卖单未成交（FOK 已取消）" });
    expect(io.order).not.toHaveBeenCalled();
    expect(io.clear).toHaveBeenCalledExactlyOnceWith("0xu");
  });

  it.each([
    { name: "timeout", watch: null, empty: true },
    { name: "query failed during cancellation", watch: canceled, empty: false },
    { name: "unrelated cancellation", watch: { ...canceled, row: { ...canceled.row, id: "other" } }, empty: true },
    { name: "delay", watch: { row: { status: "DELAYED" } }, empty: true },
    { name: "matched but no cash", watch: { outcome: "matched", row: { status: "MATCHED", size_matched: "8" } }, empty: false },
    { name: "partial fill with remainder canceled", watch: { outcome: "matched", row: { status: "CANCELED", size_matched: "4" } }, empty: true },
  ])("keeps the original sale pending without estimated proceeds: $name", async ({ watch, empty }) => {
    io.watch.mockReturnValue(watch);
    vi.mocked(readPolymarketSellCash).mockResolvedValue(empty ? "empty" : null);
    const out = await awaitPolymarketManualSellFinalOutcome({
      account: account(), buyRow: buy, sellOrderId: "0xt", fallbackPrice: .4, sharesWanted: 10,
    });
    expect(out).toMatchObject({ outcome: "pending", sellOrderId: "0xt", reason: expect.stringContaining("待场馆确认") });
    expect(out).not.toHaveProperty("ordersToSave");
    expect(io.order).not.toHaveBeenCalled();
  });

  it("never lets a cancellation mask a verified sale or a previous POST fill", async () => {
    io.watch.mockReturnValue(canceled);
    const args = { account: account(), buyRow: buy, sellOrderId: "0xt",
      postResponse: { makingAmount: "10000000", takingAmount: "5500000" } };
    vi.mocked(readPolymarketSellCash).mockResolvedValueOnce("empty");
    expect(await awaitPolymarketManualSellFinalOutcome(args)).toMatchObject({ outcome: "pending" });
    expect(await awaitPolymarketManualSellFinalOutcome(args)).toMatchObject({ outcome: "filled", sharesSold: 10 });
  });

  it("keeps the lock if a fill arrives while checking a cancellation", async () => {
    io.watch.mockReturnValue(canceled);
    vi.mocked(readPolymarketSellCash).mockImplementationOnce(async () => {
      io.watch.mockReturnValue({ outcome: "matched", row: { status: "MATCHED", size_matched: "10" } });
      return "empty" as const;
    });
    const out = await awaitPolymarketManualSellFinalOutcome({ account: account(), buyRow: buy, sellOrderId: "late" });
    expect(out).toMatchObject({ outcome: "pending" });
    expect(io.clear).not.toHaveBeenCalled();
  });

  it("discards cash if the account changes during the query", async () => {
    const active = account();
    vi.mocked(readPolymarketSellCash).mockImplementationOnce(async () => {
      active.token = "another-session";
      return { sharesSold: 10, proceedsUsdc: 5.4, fillPrice: .55 };
    });
    const out = await awaitPolymarketManualSellFinalOutcome({ account: active, buyRow: buy, sellOrderId: "old-session" });
    expect(out).toMatchObject({ outcome: "pending" });
    expect(out).not.toHaveProperty("ordersToSave");
  });

  it("cannot book a larger sale against a smaller remaining position", async () => {
    const out = await awaitPolymarketManualSellFinalOutcome({
      account: account(), buyRow: { ...buy, pmAttributedSellShares: 6 }, sellOrderId: "0xlarge",
    });
    expect(out.outcome).toBe("pending");
    expect(out).not.toHaveProperty("ordersToSave");
  });
});
