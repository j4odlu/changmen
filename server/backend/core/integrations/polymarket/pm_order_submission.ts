export interface PmOrderSubmissionBody {playerId?: unknown; order?: unknown; clientL2Timestamp?: unknown}
export type PmOrderSubmissionResult = {ok: true; info: Record<string, unknown>} | {ok: false; msg: string};
interface PmSubmitErrorView {message?: unknown; pmSubmitNotSent?: unknown}
import { pmSubmitRejectionFromHttp } from "@changmen/shared/pm_submit_response";
import { clobClockInfo, prepareClobClock } from "./clob_clock.js";
import { isAllowedPolymarketUrl, executePolymarketHttpRequest, pickPolymarketPolyHeaders, PM_SUBMIT_ORDER_POST_TIMEOUT_MS } from "./clob_proxy.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";
import { resolveOwnedPmAccount, syncAccountRowInKv } from "./pm_account_context.ts";

const ORDER_PATH = "/order";

export async function handlePmPrepareSubmit(body: PmOrderSubmissionBody, userId?: unknown): Promise<PmOrderSubmissionResult> {
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok) return resolved;
  try {
    const gateway = clobGateway(resolved.account);
    if (!isAllowedPolymarketUrl(gateway)) throw new Error("URL 不在 Polymarket 允许列表");
    const leaseMs = await prepareClobClock(gateway);
    return { ok: true, info: { ready: true, leaseMs, ...clobClockInfo(gateway) } };
  } catch (err) { return { ok: false, msg: String((err as PmSubmitErrorView).message || err) }; }
}

export async function handlePmSubmitOrder(body: PmOrderSubmissionBody, userId?: unknown): Promise<PmOrderSubmissionResult> {
  const receivedAt = performance.now();
  const resolved = await resolveOwnedPmAccount(body.playerId, userId);
  if (!resolved.ok)
    return resolved;
  const order = parseBodyField(body.order);
  if (!order || typeof order !== "object")
    return { ok: false, msg: "order 必填" };
  try {
    const gateway = clobGateway(resolved.account);
    const outboundPrepareMs = performance.now() - receivedAt;
    const result = await executePolymarketHttpRequest({
      method: "POST",
      url: `${gateway}${ORDER_PATH}`,
      l2Path: ORDER_PATH,
      accountToken: resolved.account.token,
      body: order,
      timeoutMs: PM_SUBMIT_ORDER_POST_TIMEOUT_MS,
      clientL2Timestamp: body.clientL2Timestamp,
    });
    const rejection = pmSubmitRejectionFromHttp(result.status, result.text);
    if (rejection) return { ok: true, info: { ...rejection, pmTiming: result.timing } };
    return { ok: true, info: { ...parseUpstreamJson(result) as Record<string, unknown>, pmTiming: { ...result.timing, outboundPrepareMs: outboundPrepareMs + (result.timing?.authMs || 0) } } };
  }
  catch (err) {
    if ((err as PmSubmitErrorView | null | undefined)?.pmSubmitNotSent === true)
      return { ok: true, info: { success: false, errorMsg: (err as PmSubmitErrorView).message, pmSubmitNotSent: true } };
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
