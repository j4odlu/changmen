/** 卖单直接从成交分页核实，买单保留原单快照与累计成交双重校验。 */
import type { PlatformAccount } from "@changmen/client-core/models/platformAccount";
import type { PolymarketTradeRow } from "../history/orderTradeTypes";
import { pmGetOrder, pmGetTradesById } from "../pmClientApi";
import { polymarketOrderFillTradeIds, polymarketOrderFillTotals, polymarketTradeFillTotals, type PolymarketFillOrderSnapshot } from "../facts/orderFillTotals";
import { polymarketTradeRefsOrderId } from "../history/orderTradeProcessing";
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
async function readMarketTrades(account: PlatformAccount, id: string, market?: string, makerAddress?: string) {
  const gateway = String(account.gateway || POLYMARKET_CLOB_API).replace(/\/+$/, "");
  const query = new URLSearchParams();
  if (market?.trim()) query.set("market", market.trim());
  const config = parseTokenConfig(account.token);
  const maker = makerAddress?.trim() || resolveFunder(config) || resolveApiCreds(config).address;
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
      if (!row || typeof row !== "object" || row.maker_orders != null && !Array.isArray(row.maker_orders)) return null;
      if (polymarketTradeRefsOrderId(row, id)) {
        if (typeof row.id !== "string" || !row.id.trim()) return null;
        trades.push(row);
      }
    }
    cursor = page.next_cursor.trim();
    if (cursor === "LTE=") return trades;
  }
  return null;
}

/** 只用卖单 ID 关联成交。empty 表示读完全部分页且没有匹配项，读取失败或证据不全返回 null。 */
export async function readPolymarketSellFills(account: PlatformAccount, orderId: string, minimumShares = 0,
  tokenId?: string, conditionId?: string) {
  const id = orderId.trim().toLowerCase();
  if (!id) return null;
  try {
    const trades = await readMarketTrades(account, id, conditionId);
    if (!trades) return null;
    const first = trades[0];
    if (!first) return "empty" as const;
    // 缺少历史市场信息时只从精确命中的成交腿取值，不能拿对手方的资产。
    const leg = first.taker_order_id?.trim().toLowerCase() === id ? first
      : first.maker_orders?.find(part => part.order_id?.trim().toLowerCase() === id);
    const market = conditionId?.trim() || first.market?.trim();
    const assetId = tokenId?.trim() || leg?.asset_id?.trim();
    if (!market || !assetId || trades.some(trade => !/^(TRADE_STATUS_)?CONFIRMED$/i.test(String(trade.status).trim())))
      return null;
    const total = polymarketTradeFillTotals(trades, id, "SELL", market, assetId, minimumShares);
    return total ? { ...total, trades, market, assetId } : null;
  }
  catch {
    return null;
  }
}

export async function readPolymarketOrderFillEvidence(account: PlatformAccount, orderId: string, side: "BUY" | "SELL", minimumShares = 0) {
  const id = String(orderId ?? "").trim();
  if (!id) return null;
  if (side === "SELL") {
    const fills = await readPolymarketSellFills(account, id, minimumShares);
    return fills === "empty" ? null : fills;
  }
  try {
    const first = await pmGetOrder<PolymarketFillOrderSnapshot>(account, id);
    const ids = polymarketOrderFillTradeIds(first, id, side);
    if (!ids) return null;
    const trades = ids.length
      ? await readLinkedTrades(account, ids)
      : await readMarketTrades(account, id, first.market, first.maker_address);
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
