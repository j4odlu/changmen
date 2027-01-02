/** 按关联 ID 或完整市场成交分页核实原单金额。 */
import type { PlatformAccount } from "@changmen/client-core/models/platformAccount";
import type { PolymarketTradeRow } from "../history/orderTradeTypes";
import { pmGetOrder, pmGetTradesById } from "../pmClientApi";
import { polymarketOrderFillTradeIds, polymarketOrderFillTotals, type PolymarketFillOrderSnapshot } from "../facts/orderFillTotals";
import { POLYMARKET_CLOB_API } from "../../api";
import { parseTokenConfig, resolveApiCreds, resolveFunder } from "../../auth/l2Auth";
import { polymarketL2Get } from "../../transport/transport";

async function readLinkedTrades(account: PlatformAccount, ids: string[]) {
  const batches: PolymarketTradeRow[][] = [];
  let next = 0;
  const results = await Promise.allSettled(Array.from({ length: Math.min(4, ids.length) }, async () => {
    while (next < ids.length) {
      const tradeId = ids[next++];
      const batch = await pmGetTradesById(account, tradeId);
      if (!Array.isArray(batch) || batch.some(row => String(row?.id ?? "").trim().toLowerCase() !== tradeId))
        throw new Error("PM 关联成交查询不完整");
      batches.push(batch as PolymarketTradeRow[]);
    }
  }));
  if (results.some(result => result.status === "rejected")) return null;
  return batches.flat();
}

// maker 与 taker 可能对应互补资产，按市场查询，不能用顶层 asset_id 过滤。
async function readMarketTrades(account: PlatformAccount, order: PolymarketFillOrderSnapshot, id: string) {
  const gateway = String(account.gateway || POLYMARKET_CLOB_API).replace(/\/+$/, "");
  const query = new URLSearchParams({ market: order.market!.trim() });
  const config = parseTokenConfig(account.token);
  const maker = order.maker_address?.trim() || resolveFunder(config) || resolveApiCreds(config).address;
  if (maker) query.set("maker_address", maker);
  const trades: PolymarketTradeRow[] = [];
  const seen = new Set<string>();
  let cursor = "MA==";
  while (seen.size < 50 && !seen.has(cursor)) {
    seen.add(cursor);
    query.set("next_cursor", cursor);
    const page = await polymarketL2Get<{ data: PolymarketTradeRow[]; next_cursor: string }>(
      account, gateway + "/data/trades?" + query, "/data/trades");
    if (!Array.isArray(page?.data) || typeof page.next_cursor !== "string" || !page.next_cursor.trim()) return null;
    for (const row of page.data) {
      if (row.taker_order_id?.trim().toLowerCase() === id
        || row.maker_orders?.some(part => part.order_id?.trim().toLowerCase() === id)) {
        if (typeof row.id !== "string" || !row.id.trim()) return null;
        trades.push(row);
      }
    }
    cursor = page.next_cursor;
    if (cursor === "LTE=") return trades;
  }
  return null;
}

export async function readPolymarketOrderFillEvidence(account: PlatformAccount, orderId: string, side: "BUY" | "SELL", minimumShares = 0) {
  const id = String(orderId ?? "").trim();
  if (!id) return null;
  try {
    const first = await pmGetOrder<PolymarketFillOrderSnapshot>(account, id);
    const ids = polymarketOrderFillTradeIds(first, id, side);
    if (!ids) return null;
    const trades = ids.length
      ? await readLinkedTrades(account, ids)
      : await readMarketTrades(account, first, id.toLowerCase());
    if (!trades?.length) return null;
    const expected = new Set(ids.length ? ids : trades.map(row => row.id!.trim().toLowerCase()));
    // A changed order must be reconciled with its newer IDs/quantity on the next attempt.
    const latest = await pmGetOrder<PolymarketFillOrderSnapshot>(account, id);
    const latestIds = polymarketOrderFillTradeIds(latest, id, side);
    if (!latestIds || (latestIds.length > 0 && (latestIds.length !== expected.size || latestIds.some(value => !expected.has(value))))
      || latest.asset_id !== first.asset_id || latest.market !== first.market
      || Number(latest.original_size) !== Number(first.original_size)
      || Number(latest.size_matched) !== Number(first.size_matched)) return null;
    const totals = polymarketOrderFillTotals({ ...latest, associate_trades: [...expected] }, trades, id, side, minimumShares);
    return totals ? { ...totals, order: latest, trades } : null;
  }
  catch {
    // Unknown amounts remain unknown; the caller may retry the same original order.
    return null;
  }
}

export async function readPolymarketOrderFillAmounts(account: PlatformAccount, orderId: string, side: "BUY" | "SELL", minimumShares = 0) {
  const evidence = await readPolymarketOrderFillEvidence(account, orderId, side, minimumShares);
  return evidence ? { shares: evidence.shares, usdc: evidence.usdc } : null;
}
