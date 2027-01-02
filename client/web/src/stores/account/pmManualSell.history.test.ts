import { afterEach, expect, it, vi } from "vitest";
import type { PlatformAccount } from "@/models/platformAccount";
import { pmAccountSubmitAttempts, pmSubmitScope, setPmHttpModeForTests } from "@changmen/venue-browser/polymarket";
import { isPmManualSellClosing, resumePmManualSellClosings } from "./pmManualSell";

const io = vi.hoisted(() => ({
  account: { accountId: 9, provider: "Polymarket", token: "" } as PlatformAccount,
  read: vi.fn(), write: vi.fn(), api: vi.fn(), refresh: vi.fn(), watch: vi.fn(),
}));
vi.mock("@/api/client", () => ({ post: io.api, unwrap: (response: { info: unknown }) => response.info,
  getAuthSessionVersion: () => "one", isAuthSessionCurrent: () => true }));
vi.mock("@/stores/accountStore", () => ({ useAccountStore: () => ({ accounts: [io.account], findAccount: () => io.account }) }));
vi.mock("@/stores/orderStore", () => ({ useOrderStore: () => ({ orders: new Map(), orderDate: "2027-01-02", fetchOrders: io.refresh }) }));
vi.mock("@changmen/venue-browser/shared/webBridge", () => ({ useUserStore: () => ({ userId: 1 }) }));
vi.mock("@changmen/client-core/shared/http", () => ({ directGet: io.read, directPostJson: io.write, directDeleteJson: io.write }));
vi.mock("@changmen/venue-browser/polymarket/realtime/userWs", () => ({
  registerPolymarketOrderWatch: io.watch, readPolymarketOrderWatch: () => undefined,
}));

const wallet = "0x" + "1".repeat(40);
const buy = "0x" + "a".repeat(64), sell = "0x" + "b".repeat(64);
const tx = "0x" + "c".repeat(64), market = "0x" + "d".repeat(64);
const matchedAt = Date.UTC(2026, 11, 25);
afterEach(() => {
  localStorage.clear(); sessionStorage.clear();
  setPmHttpModeForTests(null); vi.clearAllMocks(); vi.useRealTimers();
});

it.each([
  { state: "accepted", patch: {} },
  { state: "accepted", patch: { associate_trades: null } },
  { state: "accepted", patch: { associate_trades: [] } },
  { state: "submit_unknown", patch: {} },
  { state: "dispatching", patch: { associate_trades: null } },
])("restores a past sale from the local journal, verifies cash, saves once and clears the lock %j", async ({ state, patch }) => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2027, 0, 2));
  setPmHttpModeForTests("direct");
  io.account.token = JSON.stringify({ funder: wallet, walletAddress: wallet, apiKey: "offline", secret: "dGVzdA==", passphrase: "offline" });
  localStorage.setItem("changmen:pm:submission:v1:old", JSON.stringify({
    id: "old", state, accountId: 9, scope: pmSubmitScope(io.account), side: "SELL",
    parentBuyId: buy, orderHash: sell, submittedAt: matchedAt - 1000,
    tokenId: "101", makerAmount: "10000000", takerAmount: "6000000",
    ...(state === "accepted" ? { acceptedOrderId: sell,
      evidence: { quantityUnit: "shares", row: { id: sell, status: "matched", size_matched: "4" } } } : {}),
  }));
  const saved: unknown[] = [];
  io.api.mockImplementation(async (action, body) => {
    if (action === "Client_GetPlayerOrder") {
      expect(body).toMatchObject({ playerId: 9, pmSellParentIds: [buy], includeLogs: false });
      return { success: 1, info: { logs: [], orders: [{ Type: "Polymarket", OrderID: buy, PlayerID: 9, Link: 12,
        BetMoney: 33.5, Status: "None", CreateAt: matchedAt - 60000, PmShares: 10, PmStakeUsdc: 5,
        PmTokenId: "101", PmConditionId: market, PmSide: "buy", PmSellState: "open" }] } };
    }
    if (action !== "Client_SaveOrder") throw Error(action);
    saved.push(JSON.parse(body.orders));
    return { success: 1, info: true };
  });
  io.read.mockImplementation(async raw => {
    const url = new URL(raw);
    if (url.pathname === "/data/order/" + sell)
      return { id: sell, market, asset_id: "101", side: "SELL", status: "MATCHED", original_size: "10", size_matched: "10", ...patch };
    if (url.pathname === "/data/trades" && url.searchParams.get("market") === market)
      return { data: [{ id: "fill", market, asset_id: "101", side: "SELL", size: "10", price: ".6",
        taker_order_id: sell, match_time: String(matchedAt / 1000), transaction_hash: tx, status: "TRADE_STATUS_CONFIRMED" }], next_cursor: "LTE=" };
    if (url.pathname === "/v2/activity" && url.searchParams.get("user") === wallet)
      return { data: [{ type: "TRADE", side: "SELL", token_id: "101", condition_id: market, proxy_wallet: wallet,
        size: 10, price: .6, usdc_size: 5.9, transaction_hash: tx }], pagination: { has_more: false, next_cursor: null } };
    throw Error("Unexpected request: " + raw);
  });
  const task = resumePmManualSellClosings();
  await vi.advanceTimersByTimeAsync(15000);
  await task;
  await resumePmManualSellClosings();
  expect(saved).toMatchObject([[
    { orderId: buy, pmSellState: "closed", pmLastSellOrderId: sell, pmSellProceeds: 5.9, pmRealizedPnlUsdc: .9,
      positionEvents: { sells: [{ id: sell, shares: 10, at: matchedAt }] } },
    { orderId: sell, pmSide: "sell", pmBuyOrderId: buy, createAt: matchedAt, link: 12 },
  ]]);
  expect(io.write).not.toHaveBeenCalled();
  expect(io.watch).not.toHaveBeenCalled();
  const urls = io.read.mock.calls.map(([raw]) => new URL(raw));
  expect(urls.filter(url => url.pathname === "/data/trades")).toHaveLength(2);
  const cashReads = urls.filter(url => url.pathname === "/v2/activity");
  expect(cashReads).toHaveLength(1);
  expect(cashReads[0]?.searchParams.get("end")).toBe(String(matchedAt / 1000 + 3600));
  expect(io.refresh).toHaveBeenCalledExactlyOnceWith("2027-01-02");
  expect(pmAccountSubmitAttempts(io.account)).toEqual([]);
  expect(isPmManualSellClosing(buy)).toBe(false);
});
