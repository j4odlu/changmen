export interface PmReadRequestBody {playerId?: unknown; id?: unknown; tradeId?: unknown; tradeID?: unknown; after?: unknown; maxPages?: unknown; orderId?: unknown; assetId?: unknown; tokenId?: unknown}
export type PmReadHandlerResult = {ok: true; info: unknown} | {ok: false; msg: string; upstreamStatus?: number};
import { isAllowedPolymarketUrl, executePolymarketHttpRequest, pickPolymarketPolyHeaders, PM_SUBMIT_ORDER_POST_TIMEOUT_MS } from "./clob_proxy.js";
import { fetchPolymarketTradesSince, fetchPolymarketTradesById } from "./clob_l2.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";
import { resolveOwnedPmAccount, syncAccountRowInKv } from "./pm_account_context.ts";

const ORDER_PATH_PREFIX = "/data/order/";
const OPEN_ORDERS_PATH = "/data/orders";

export async function handlePmGetTrades(body: PmReadRequestBody, userId?: unknown): Promise<PmReadHandlerResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const tradeId = String(body.id ?? body.tradeId ?? body.tradeID ?? "").trim();
  try {
    if (tradeId) {
      const trades = await fetchPolymarketTradesById({
        token: resolved.account.token,
        gateway: clobGateway(resolved.account),
        tradeId,
      });
      return { ok: true, info: trades };
    }
    const afterSec = Number(body.after);
    if (!Number.isFinite(afterSec) || afterSec <= 0)
      return { ok: false, msg: "after 或 id 必填" };
    const maxPages = Math.min(Math.max(Number(body.maxPages) || 30, 1), 30);
    const trades = await fetchPolymarketTradesSince({
      token: resolved.account.token,
      gateway: clobGateway(resolved.account),
      afterSec: Math.floor(afterSec),
      maxPages,
    });
    return { ok: true, info: trades };
  }
  catch (err) {
    return pmReadFailure(err);
  }
}

export async function handlePmGetOrder(body: PmReadRequestBody, userId?: unknown): Promise<PmReadHandlerResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const orderId = String(body.orderId ?? "").trim();
  if (!orderId)
    return { ok: false, msg: "orderId 必填" };
  const path = `${ORDER_PATH_PREFIX}${orderId}`;
  try {
    const gateway = clobGateway(resolved.account);
    const result = await executePolymarketHttpRequest({
      method: "GET",
      url: `${gateway}${path}`,
      l2Path: path,
      accountToken: resolved.account.token,
    });
    return { ok: true, info: parseUpstreamJson(result) };
  }
  catch (err) {
    return pmReadFailure(err);
  }
}

export async function handlePmGetOpenOrders(body: PmReadRequestBody, userId?: unknown): Promise<PmReadHandlerResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const gateway = clobGateway(resolved.account);
  const assetId = String(body.assetId ?? body.tokenId ?? "").trim();
  const qs = new URLSearchParams();
  if (assetId)
    qs.set("asset_id", assetId);
  if (body.id)
    qs.set("id", String(body.id));
  const l2Path = qs.toString() ? `${OPEN_ORDERS_PATH}?${qs.toString()}` : OPEN_ORDERS_PATH;
  try {
    const result = await executePolymarketHttpRequest({
      method: "GET",
      url: `${gateway}${l2Path}`,
      l2Path: OPEN_ORDERS_PATH,
      accountToken: resolved.account.token,
    });
    return { ok: true, info: parseUpstreamJson(result) };
  }
  catch (err) {
    return pmReadFailure(err);
  }
}
