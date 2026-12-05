import type {PfOrderPollingOptions} from './pf_orders.js';
import type {PfWalletSettlementHint} from './pf_wallet_events_parse.js';
import type {PfOfficialFillInput} from './pf_fill.js';
type OrderView = {status?: unknown; id?: unknown};
type FetchOrder = (hash: string) => unknown | Promise<unknown>;

/**
 * Predict.fun 官方订单查询 + 状态映射
 * @see https://dev.predict.fun/get-order-by-hash-25326901e0
 * @see https://dev.predict.fun/get-orders-25326902e0
 *
 * OrderStatus: OPEN | FILLED | EXPIRED | CANCELLED | INVALIDATED
 * 列表 filter 仅 OPEN | FILLED；拒单态须按 hash 单查。
 */

import { fetchPredictOrderByHash, fetchPredictOrdersList, fetchHousePredictOrderByHash } from "./pf_order_queries.ts";
import { hasWalletFeeSignal, mapPredictOfficialStatusToVenue, settlementFromPredictOfficialStatus, isPredictOfficialTerminal, extractPredictOrderHash, extractPredictOrderId, mapPredictOrderToVenueOrder, isOpenChangmenOrderStatus } from "./pf_order_projection.ts";
import { hasBuyFillCostSignal } from "./pf_fill.js";
import {
  ensureHouseWalletEventsStarted,
  getHouseWalletSettlementHint,
  officialStubFromWalletHint,
  waitForHouseWalletSettlementHint,
  attachWalletFeeToOfficial,
} from "./pf_wallet_events.js";

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 用户 JWT 轮询 Get-by-hash 至终态（无 house wallet events）。
 * @param {string} hash
 * @param {string} jwt
 * @param {{ attempts?: number, intervalMs?: number }} [opts]
 */
export async function waitForPredictOrderTerminal(hash?: unknown, jwt?: unknown, opts: PfOrderPollingOptions = {}): Promise<unknown> {
  const key = String(hash ?? "").trim();
  const token = String(jwt ?? "").trim();
  if (!key || !token)
    return null;
  const attempts = Math.max(1, Number(opts.attempts) || 25);
  const intervalMs = Math.max(50, Number(opts.intervalMs) || 300);
  let last: unknown = null;
  for (let i = 0; i < attempts; i += 1) {
    last = await fetchPredictOrderByHash(key, token);
    if (last && isPredictOfficialTerminal((last as OrderView).status))
      return last;
    if (i + 1 >= attempts)
      break;
    await sleep(intervalMs);
  }
  return last;
}

/**
 * GetOrder + wallet hint：优先 predictWalletEvents 终态，REST Get-by-hash 兜底/校正金额。
 * @param {string} hashOrId
 * @param {{ fetchOrder?: (h: string) => Promise<object|null> }} [opts]
 * @returns {Promise<object|null>}
 */
export async function fetchHousePredictOrderResolved(hashOrId?: unknown, opts: PfOrderPollingOptions = {}): Promise<unknown> {
  const key = String(hashOrId ?? "").trim();
  if (!key)
    return null;

  ensureHouseWalletEventsStarted();
  const fetchOrder = opts.fetchOrder || fetchHousePredictOrderByHash;

  const resolveHint = (official: unknown) => (
    getHouseWalletSettlementHint(key)
    || ((official as OrderView)?.id ? getHouseWalletSettlementHint(String((official as OrderView).id)) : null)
    || (extractPredictOrderHash(official)
      ? getHouseWalletSettlementHint(extractPredictOrderHash(official))
      : null)
  );

  // Wallet-first：拒单可直接 stub（省 REST）；成交尽量先 REST 校正金额
  const earlyHint = resolveHint(null);
  if (earlyHint && earlyHint.settlement !== "pending") {
    if (earlyHint.settlement === "unfilled") {
      const stub = officialStubFromWalletHint(earlyHint);
      if (stub)
        return stub;
    }
    const officialFilled = await fetchOrder(key);
    if (officialFilled && isPredictOfficialTerminal((officialFilled as OrderView).status))
      return attachWalletFeeToOfficial(officialFilled, earlyHint);
    return officialStubFromWalletHint(earlyHint) || officialFilled;
  }

  let official = await fetchOrder(key);
  if (official && isPredictOfficialTerminal((official as OrderView).status)) {
    const hintAfter = resolveHint(official);
    return attachWalletFeeToOfficial(official, hintAfter);
  }

  const hint = resolveHint(official);
  if (!hint || hint.settlement === "pending")
    return official;

  // REST 滞后：用 wallet stub（不再二次 REST）
  return officialStubFromWalletHint(hint) || official;
}

/**
 * 卖出入账前：市场有费率时必须挂上 wallet 手续费，否则抛错（禁止毛额落库）。
 * feeRateBps===0 时官网通常不推 fee，直接返回。
 * @param {object|null|undefined} official
 * @param {string} hash
 * @param {{ feeRateBps?: number, timeoutMs?: number }} [opts]
 */
export async function awaitHouseOrderFee(official?: unknown, hash?: unknown, opts: PfOrderPollingOptions = {}): Promise<unknown> {
  const feeRateBps = Number(opts.feeRateBps) || 0;
  if (feeRateBps <= 0)
    return official ?? null;
  let out = official ?? null;
  if (hasWalletFeeSignal(out))
    return out;

  const key = String(hash ?? "").trim();
  if (!key)
    throw new Error("卖出确认失败，请稍后重试");

  ensureHouseWalletEventsStarted();
  const timeoutMs = Math.max(1_000, Number(opts.timeoutMs) || 15_000);
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const hint = getHouseWalletSettlementHint(key)
      || ((out as OrderView)?.id ? getHouseWalletSettlementHint(String((out as OrderView).id)) : null);
    if (hint) {
      out = attachWalletFeeToOfficial(out, hint) || out;
      if (hasWalletFeeSignal(out))
        return out;
    }
    const left = deadline - Date.now();
    if (left <= 0)
      break;
    await sleep(Math.min(300, left));
  }

  // 用户只认 changmen/RDS：内部等 fee 失败时勿暴露官网手续费细节
  throw new Error("卖出确认超时，请稍后重试");
}

/**
 * 用 wallet hint 收束（拒单可 stub；成交优先 REST 校正金额）。
 * @param {string} key
 * @param {object} hint
 * @param {(h: string) => Promise<object|null>} fetchOrder
 * @returns {Promise<object|null>}
 */
async function resolveFromWalletHint(key: string, hint: PfWalletSettlementHint | null | undefined, fetchOrder: FetchOrder): Promise<unknown> {
  if (!hint || hint.settlement === "pending")
    return null;
  if (hint.settlement === "unfilled") {
    const stub = officialStubFromWalletHint(hint);
    if (stub)
      return stub;
  }
  const official = await fetchOrder(key);
  if (official && isPredictOfficialTerminal((official as OrderView).status))
    return attachWalletFeeToOfficial(official, hint);
  return officialStubFromWalletHint(hint) || official;
}

/**
 * REST 终态订单尽量挂上 wallet 实付/手续费；
 * FILLED 且尚无实付信号或尚无手续费时短等 wallet（卖出净额依赖 fee）。
 * @param {string} key
 * @param {object} official
 * @param {number} deadlineMs
 */
async function finalizeTerminalOfficial(key: string, official: unknown, deadlineMs: number): Promise<unknown> {
  if (!official)
    return official;
  const resolveHint = () => (
    getHouseWalletSettlementHint(key)
    || ((official as OrderView)?.id ? getHouseWalletSettlementHint(String((official as OrderView).id)) : null)
    || null
  );
  let hint = resolveHint();
  let out = attachWalletFeeToOfficial(official, hint) || official;

  const st = String((official as OrderView).status ?? "").toUpperCase();
  const needWallet = st === "FILLED"
    && (!hasBuyFillCostSignal(out as PfOfficialFillInput | null | undefined) || !hasWalletFeeSignal(out));
  if (needWallet) {
    const left = Math.max(0, deadlineMs - Date.now());
    // REST 先到、wallet value/fee 迟到：最多再等 1.2s（或剩余时限）
    const waitMs = Math.min(1200, left);
    if (waitMs > 0) {
      const late = await Promise.race([
        waitForHouseWalletSettlementHint(key, waitMs),
        sleep(waitMs).then(() => null),
      ]);
      hint = late || resolveHint();
      out = attachWalletFeeToOfficial(official, hint) || official;
    }
  }
  return out;
}

/**
 * 轮询官方 GetOrder 直至终态（FILLED / CANCELLED / …）或超时。
 * 并行消费 house `predictWalletEvents`：间隔内 race hint，有终态立即收束（少打 REST）。
 * @param {string} hash typed-data hash
 * @param {{ attempts?: number, intervalMs?: number, fetchOrder?: (h: string) => Promise<object|null> }} [opts]
 * @returns {Promise<object|null>} 最后一次官方 OrderData；超时可能仍为 OPEN
 */
export async function waitForHouseOrderTerminal(hash?: unknown, opts: PfOrderPollingOptions = {}): Promise<unknown> {
  const key = String(hash ?? "").trim();
  if (!key)
    return null;
  const attempts = Math.max(1, Number(opts.attempts) || 25);
  const intervalMs = Math.max(50, Number(opts.intervalMs) || 300);
  const fetchOrder = opts.fetchOrder || fetchHousePredictOrderByHash;
  const timeoutMs = attempts * intervalMs;
  const deadline = Date.now() + timeoutMs;

  ensureHouseWalletEventsStarted();

  let last: unknown = null;
  const walletHintPromise = waitForHouseWalletSettlementHint(key, timeoutMs);

  for (let i = 0; i < attempts; i += 1) {
    const peeked = getHouseWalletSettlementHint(key);
    if (peeked && peeked.settlement !== "pending") {
      const fromHint = await resolveFromWalletHint(key, peeked, fetchOrder);
      if (fromHint)
        return fromHint;
    }

    last = await fetchOrder(key);
    if (last && isPredictOfficialTerminal((last as OrderView).status))
      return finalizeTerminalOfficial(key, last, deadline);

    if (i + 1 >= attempts)
      break;

    const remaining = Math.max(0, deadline - Date.now());
    if (remaining <= 0)
      break;

    // 间隔内若 wallet 终态到达则立即醒来，勿干等 interval
    const early = await Promise.race([
      walletHintPromise,
      sleep(Math.min(intervalMs, remaining)).then(() => null),
    ]);
    if (early && early.settlement !== "pending") {
      const fromHint = await resolveFromWalletHint(key, early, fetchOrder);
      if (fromHint)
        return fromHint;
    }
  }

  // 循环结束后再 peek / 在剩余时限内等 hint（修复旧版 Promise.race(resolve(null)) 空转）
  let lateHint = getHouseWalletSettlementHint(key);
  if (!lateHint || lateHint.settlement === "pending") {
    const left = Math.max(0, deadline - Date.now());
    if (left > 0) {
      lateHint = await Promise.race([
        walletHintPromise,
        sleep(left).then(() => null),
      ]);
    }
  }
  if (lateHint && lateHint.settlement !== "pending") {
    const fromHint = await resolveFromWalletHint(key, lateHint, fetchOrder);
    if (fromHint)
      return fromHint;
  }

  return last;
}
