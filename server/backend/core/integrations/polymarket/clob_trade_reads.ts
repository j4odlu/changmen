export interface PmClobMakerRow extends Record<string, unknown> {maker_address?: unknown; owner?: unknown}
export interface PmClobTradeRow extends Record<string, unknown> {owner?: unknown; maker_orders?: PmClobMakerRow[] | null}
export interface ClobTradesSinceInput {token?: unknown; gateway?: unknown; afterSec?: unknown; maxPages?: unknown}
export interface ClobTradesByIdInput {token?: unknown; gateway?: unknown; tradeId?: unknown}
type ClobTradePage = {data?: unknown; next_cursor?: unknown};
import crypto from "node:crypto";
import { parsePolymarketTokenConfig, resolvePolymarketApiCreds, collectPolymarketUserAddresses, isUserMakerOrderLeg, buildPolymarketL2Headers, buildPolymarketL2HeadersFromToken } from "./clob_l2_auth.ts";

const DEFAULT_CLOB = "https://clob.polymarket.com";
const TRADES_PATH = "/data/trades";
const NO_MORE_CURSOR = "LTE=";



function isTradeConfirmed(status?: unknown): boolean {
  const normalized = String(status ?? "").trim().toUpperCase();
  if (!normalized)
    return false;
  if (normalized.includes("FAILED") || normalized.includes("CANCEL"))
    return false;
  return normalized.includes("CONFIRMED")
    || normalized.includes("MATCHED")
    || normalized.includes("MINED")
    || normalized.includes("RETRYING");
}

export function flattenPolymarketTrades(trades: readonly PmClobTradeRow[], userAddresses?: ReadonlySet<string> | null): PmClobTradeRow[] {
  const out: PmClobTradeRow[] = [];
  for (const trade of trades) {
    const role = String(trade?.trader_side ?? trade?.type ?? "").trim().toUpperCase();
    if (role.includes("MAKER") && Array.isArray(trade?.maker_orders) && trade.maker_orders.length) {
      for (const mo of trade.maker_orders) {
        if (!isUserMakerOrderLeg(mo, trade, userAddresses))
          continue;
        const orderId = String(mo?.order_id ?? "").trim();
        if (!orderId)
          continue;
        out.push({
          ...trade,
          taker_order_id: orderId,
          size: mo.matched_amount ?? trade.size,
          price: mo.price ?? trade.price,
          outcome: mo.outcome ?? trade.outcome,
          asset_id: mo.asset_id ?? trade.asset_id,
          side: mo.side ?? trade.side ?? "BUY",
        });
      }
      continue;
    }
    const orderId = String(trade?.taker_order_id ?? "").trim();
    if (orderId)
      out.push(trade);
  }
  return out;
}

/** 按 taker_order_id 聚合 BUY 成交 */
export function indexPolymarketBuyTrades(trades: readonly PmClobTradeRow[], userAddresses?: ReadonlySet<string> | null): Map<string, PmClobTradeRow & {size: string}> {
  const byOrder = new Map<string, PmClobTradeRow & {_sizeSum: number}>();
  for (const trade of flattenPolymarketTrades(trades, userAddresses)) {
    if (String(trade?.side ?? "").trim().toUpperCase() !== "BUY")
      continue;
    if (!isTradeConfirmed(trade?.status))
      continue;
    const orderId = String(trade?.taker_order_id ?? "").trim();
    if (!orderId)
      continue;

    const size = Number(trade.size) || 0;
    const matchSec = Number(trade.match_time) || 0;
    const existing = byOrder.get(orderId);
    if (!existing) {
      byOrder.set(orderId, { ...trade, taker_order_id: orderId, _sizeSum: size });
      continue;
    }
    existing._sizeSum += size;
    if (matchSec >= (Number(existing.match_time) || 0))
      existing.match_time = trade.match_time;
  }

  const out = new Map<string, PmClobTradeRow & {size: string}>();
  for (const [orderId, row] of byOrder) {
    const { _sizeSum, ...rest } = row;
    out.set(orderId, { ...rest, size: String(_sizeSum) });
  }
  return out;
}

export async function fetchPolymarketTradesSince({
  token,
  gateway = DEFAULT_CLOB,
  afterSec,
  maxPages = 30,
}: ClobTradesSinceInput): Promise<unknown[]> {
  const headers = buildPolymarketL2HeadersFromToken(token, "GET", TRADES_PATH) as Record<string, string> | null;
  if (!headers)
    throw new Error("缺少 Polymarket L2 凭据（walletAddress + apiCreds）");

  const host = String(gateway || DEFAULT_CLOB).replace(/\/+$/, "");
  const all: unknown[] = [];
  let nextCursor: unknown;

  for (let page = 0; page < (maxPages as number); page++) {
    const params = new URLSearchParams({ after: String(Math.floor(afterSec as number)) });
    if (nextCursor)
      params.set("next_cursor", nextCursor as string);
    const res = await fetch(`${host}${TRADES_PATH}?${params.toString()}`, {
      headers,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok)
      throw Object.assign(new Error(`CLOB ${res.status} ${host}${TRADES_PATH}`), { status: res.status });
    const data = await res.json() as ClobTradePage | null | undefined;
    const batch = Array.isArray(data?.data) ? data.data : [];
    all.push(...batch);
    nextCursor = data?.next_cursor;
    if (!nextCursor || nextCursor === NO_MORE_CURSOR || batch.length === 0)
      break;
  }
  return all;
}

/** 官方 getTrades({ id }, onlyFirstPage) */
export async function fetchPolymarketTradesById({
  token,
  gateway = DEFAULT_CLOB,
  tradeId,
}: ClobTradesByIdInput): Promise<unknown[]> {
  const id = String(tradeId ?? "").trim();
  if (!id)
    return [];
  const headers = buildPolymarketL2HeadersFromToken(token, "GET", TRADES_PATH) as Record<string, string> | null;
  if (!headers)
    throw new Error("缺少 Polymarket L2 凭据（walletAddress + apiCreds）");

  const host = String(gateway || DEFAULT_CLOB).replace(/\/+$/, "");
  const params = new URLSearchParams({ id });
  const res = await fetch(`${host}${TRADES_PATH}?${params.toString()}`, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok)
    throw Object.assign(new Error(`CLOB ${res.status} ${host}${TRADES_PATH}`), { status: res.status });
  const data = await res.json() as ClobTradePage | null | undefined;
  return Array.isArray(data?.data) ? data.data : [];
}

/** 公开接口：Gamma 缺失时 CLOB 仍保留 tokens[].winner */
export async function fetchClobMarketByConditionId(conditionId?: unknown, gateway: unknown = DEFAULT_CLOB): Promise<object | null> {
  const id = String(conditionId ?? "").trim();
  if (!id)
    return null;
  const host = String(gateway || DEFAULT_CLOB).replace(/\/+$/, "");
  const res = await fetch(`${host}/markets/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok)
    return null;
  const data: unknown = await res.json();
  return data && typeof data === "object" ? data : null;
}
