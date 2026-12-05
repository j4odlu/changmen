export interface PmHttpRequestBody {method?: unknown; url?: unknown; l2Path?: unknown; playerId?: unknown; polyHeaders?: unknown; body?: unknown}
export interface PmBookRequestBody {tokenId?: unknown; gateway?: unknown}
export type PmHttpHandlerResult = {ok: true; info: unknown} | {ok: false; msg: string};
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import * as dbStore from "../../db/store.js";
import store from "../../esport-api/store.js";
import { isAllowedPolymarketUrl, executePolymarketHttpRequest, pickPolymarketPolyHeaders, PM_SUBMIT_ORDER_POST_TIMEOUT_MS } from "./clob_proxy.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";

const DEFAULT_CLOB = "https://clob.polymarket.com";

export async function handlePmHttpRequest(body: PmHttpRequestBody, userId?: unknown): Promise<PmHttpHandlerResult> {
  if (!userId)
    return { ok: false, msg: "请先登录" };

  const method = String(body.method || "GET").trim().toUpperCase();
  const url = String(body.url || "").trim();
  if (!url)
    return { ok: false, msg: "url 必填" };

  const l2Path = String(body.l2Path || "").trim();
  const playerId = body.playerId;
  let accountToken;
  if (playerId && l2Path) {
    const owned = await assertPlayerOwnedByUser(playerId, userId);
    if (!owned.ok)
      return owned;
    await dbStore.refreshAccountsFromRdsIfEmpty(userId);
    const row = findPolymarketAccountRow(store.getAccountsForUser(userId), playerId);
    if (!row?.token)
      return { ok: false, msg: "PM 账号不存在或缺少 token" };
    accountToken = row.token;
  }

  const polyHeaders = pickPolymarketPolyHeaders(parseBodyField(body.polyHeaders));
  if (l2Path && !accountToken && !polyHeaders)
    return { ok: false, msg: "L2 请求需要 playerId 或 polyHeaders" };

  try {
    const result = await executePolymarketHttpRequest({
      method,
      url,
      l2Path: l2Path || undefined,
      accountToken,
      polyHeaders,
      body: parseBodyField(body.body),
    });
    return { ok: true, info: result };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}

export async function handlePmGetBook(body: PmBookRequestBody, userId?: unknown): Promise<PmHttpHandlerResult> {
  void userId;
  const tokenId = String(body.tokenId ?? "").trim();
  if (!tokenId)
    return { ok: false, msg: "tokenId 必填" };
  const gateway = String(body.gateway || DEFAULT_CLOB).replace(/\/+$/, "");
  const params = new URLSearchParams({ token_id: tokenId });
  try {
    const result = await executePolymarketHttpRequest({
      method: "GET",
      url: `${gateway}/book?${params.toString()}`,
    });
    return { ok: true, info: parseUpstreamJson(result) };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
