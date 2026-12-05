import type {PmOwnedAccountResult} from './pm_account_context.ts';
export interface PmOrderControlBody {playerId?: unknown; heartbeatId?: unknown; heartbeat_id?: unknown; orderId?: unknown; orderID?: unknown}
export type PmOrderControlResult = {ok: true; info: unknown} | {ok: false; msg: string};
import { isAllowedPolymarketUrl, executePolymarketHttpRequest, pickPolymarketPolyHeaders, PM_SUBMIT_ORDER_POST_TIMEOUT_MS } from "./clob_proxy.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";
import { resolveOwnedPmAccount, syncAccountRowInKv } from "./pm_account_context.ts";

const ORDER_PATH = "/order";
const HEARTBEAT_PATH = "/v1/heartbeats";

export async function handlePmHeartbeat(body: PmOrderControlBody, userId?: unknown): Promise<PmOrderControlResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const gateway = clobGateway(resolved.account);
  let heartbeatId = String(body.heartbeatId ?? body.heartbeat_id ?? "").trim();

  async function postOnce(id: string): Promise<unknown> {
    const payload = { heartbeat_id: id };
    const result = await executePolymarketHttpRequest({
      method: "POST",
      url: `${gateway}${HEARTBEAT_PATH}`,
      l2Path: HEARTBEAT_PATH,
      accountToken: (resolved as Extract<PmOwnedAccountResult, {ok: true}>).account.token,
      body: payload,
    });
    return parseUpstreamJson(result);
  }

  try {
    const res = await postOnce(heartbeatId);
    const nextId = extractHeartbeatId(res) || heartbeatId;
    return { ok: true, info: { heartbeat_id: nextId } };
  }
  catch (err) {
    const recovered = extractHeartbeatIdFromError(err);
    if (!recovered)
      return { ok: false, msg: err instanceof Error ? err.message : String(err) };
    try {
      const res = await postOnce(recovered);
      const nextId = extractHeartbeatId(res) || recovered;
      return { ok: true, info: { heartbeat_id: nextId } };
    }
    catch (retryErr) {
      return { ok: false, msg: retryErr instanceof Error ? retryErr.message : String(retryErr) };
    }
  }
}

export async function handlePmCancelOrder(body: PmOrderControlBody, userId?: unknown): Promise<PmOrderControlResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const orderId = String(body.orderId ?? body.orderID ?? "").trim();
  if (!orderId)
    return { ok: false, msg: "orderId 必填" };
  try {
    const gateway = clobGateway(resolved.account);
    const payload = { orderID: orderId };
    const result = await executePolymarketHttpRequest({
      method: "DELETE",
      url: `${gateway}${ORDER_PATH}`,
      l2Path: ORDER_PATH,
      accountToken: resolved.account.token,
      body: payload,
    });
    return { ok: true, info: parseUpstreamJson(result) };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
