import type { PfUserVenueOrder, PfUserBalanceInfo, PfUserSubmitOrderInfo, PfUserGetOrderInfo, PfUserSubmitSellInfo } from './pf_user_dto.js';

/**
 * 用户侧 PF API DTO：changmen 处理后的结果，不含官网原文 / 官网 fee / 链上实付。
 * 管理端仍走 rowToOrder / mapAdminOrderRow 完整字段。
 *
 * 用户可见生命周期见 `pf_lifecycle.js`（open|closed|settled；closing 对外折叠为 open）。
 */

import { toUserPfSellState } from "./pf_lifecycle.js";

/** @type {ReadonlySet<string>} */
const USER_PF_VENUE_ORDER_KEYS = new Set([
  "provider",
  "orderId",
  "odds",
  "createAt",
  "betMoney",
  "reward",
  "money",
  "status",
  "game",
  "match",
  "bet",
  "item",
  "link",
  "pfSide",
  "pfBuyOrderId",
  "pfSellState",
  "pfSellOrderId",
  "pfSellProceeds",
  "pfShares",
  "pfHoldShares",
  "pfNotionalUsdt",
  "pfBookPrice",
  "pfTokenId",
  "pfMarketId",
]);

/**
 * VenueOrder → 用户可读订单（白名单）。
 * @param {object|null|undefined} order
 * @returns {object|null}
 */
export function toUserPfVenueOrder(order?: unknown): PfUserVenueOrder | null {
  if (!order || typeof order !== "object")
    return null;
  /** @type {Record<string, unknown>} */
  const out: PfUserVenueOrder = {};
  for (const key of USER_PF_VENUE_ORDER_KEYS) {
    if ((order as Record<string, unknown>)[key] !== undefined)
      (out as Record<string, unknown>)[key] = (order as Record<string, unknown>)[key];
  }
  const sellState = toUserPfSellState(order);
  if (sellState)
    out.pfSellState = sellState;
  else
    delete out.pfSellState;
  return out;
}

/**
 * @param {object|null|undefined} order
 * @returns {object[]}
 */
export function toUserPfVenueOrders(orders?: unknown): PfUserVenueOrder[] {
  if (!Array.isArray(orders))
    return [];
  return orders.map(toUserPfVenueOrder).filter(Boolean) as PfUserVenueOrder[];
}

/**
 * Pf_RefreshBalance / 余额发布回包：只含账本字段，不含 ACCOUNT 整行配置。
 * PredictFun 不用 A8 credit，余额只看 balance（RDS total_balance）。
 * @param {Record<string, unknown>} info
 */
export function toUserPfBalanceInfo(info: Record<string, unknown>): PfUserBalanceInfo;
export function toUserPfBalanceInfo<T>(info: T): T | PfUserBalanceInfo;
export function toUserPfBalanceInfo(info: unknown): unknown {
  if (!info || typeof info !== "object")
    return info;
  /** @type {Record<string, unknown>} */
  const out: PfUserBalanceInfo = {
    accountId: Number((info as Record<string, unknown>).accountId),
    balance: Number((info as Record<string, unknown>).balance) || 0,
    currency: String((info as Record<string, unknown>).currency || "USDT"),
  };
  if ((info as Record<string, unknown>).totalProfit != null)
    out.totalProfit = Number((info as Record<string, unknown>).totalProfit) || 0;
  if ((info as Record<string, unknown>).unsettle != null)
    out.unsettle = Number((info as Record<string, unknown>).unsettle) || 0;
  if ((info as Record<string, unknown>).orderCount != null)
    out.orderCount = Number((info as Record<string, unknown>).orderCount) || 0;
  if ((info as Record<string, unknown>).settledPnl != null)
    out.settledPnl = Number((info as Record<string, unknown>).settledPnl) || 0;
  if ((info as Record<string, unknown>).openStake != null)
    out.openStake = Number((info as Record<string, unknown>).openStake) || 0;
  return out;
}

/**
 * Pf_SubmitOrder 成功回包：仅受理结果 + changmen 报价，不含官网 result。
 * @param {Record<string, unknown>} info
 */
export function toUserPfSubmitOrderInfo(info: Record<string, unknown>): PfUserSubmitOrderInfo;
export function toUserPfSubmitOrderInfo<T>(info: T): T | PfUserSubmitOrderInfo;
export function toUserPfSubmitOrderInfo(info: unknown): unknown {
  if (!info || typeof info !== "object")
    return info;
  return {
    orderId: (info as Record<string, unknown>).orderId,
    code: (info as Record<string, unknown>).code ?? null,
    bookPrice: (info as Record<string, unknown>).bookPrice,
    bookOdds: (info as Record<string, unknown>).bookOdds,
    playerId: (info as Record<string, unknown>).playerId,
    pending: (info as Record<string, unknown>).pending ?? true,
    ...((info as Record<string, unknown>).balance != null ? { balance: (info as Record<string, unknown>).balance } : {}),
    ...((info as Record<string, unknown>).totalProfit != null ? { totalProfit: (info as Record<string, unknown>).totalProfit } : {}),
  } satisfies PfUserSubmitOrderInfo;
}

/**
 * Pf_GetOrder 回包：settlement + 脱敏订单，不含 official。
 * @param {Record<string, unknown>} info
 */
export function toUserPfGetOrderInfo(info: Record<string, unknown>): PfUserGetOrderInfo;
export function toUserPfGetOrderInfo<T>(info: T): T | PfUserGetOrderInfo;
export function toUserPfGetOrderInfo(info: unknown): unknown {
  if (!info || typeof info !== "object")
    return info;
  return {
    orderId: (info as Record<string, unknown>).orderId,
    found: Boolean((info as Record<string, unknown>).found),
    settlement: (info as Record<string, unknown>).settlement,
    order: toUserPfVenueOrder((info as Record<string, unknown>).order),
    refunded: Boolean((info as Record<string, unknown>).refunded),
  } satisfies PfUserGetOrderInfo;
}

/**
 * Pf_SubmitSell 回包：用户可见回款，不含 officialStatus。
 * @param {Record<string, unknown>} info
 */
export function toUserPfSubmitSellInfo(info: Record<string, unknown>): PfUserSubmitSellInfo;
export function toUserPfSubmitSellInfo<T>(info: T): T | PfUserSubmitSellInfo;
export function toUserPfSubmitSellInfo(info: unknown): unknown {
  if (!info || typeof info !== "object")
    return info;
  return {
    buyOrderId: (info as Record<string, unknown>).buyOrderId,
    sellOrderId: (info as Record<string, unknown>).sellOrderId,
    shares: (info as Record<string, unknown>).shares,
    proceedsUsdt: (info as Record<string, unknown>).proceedsUsdt,
    profit: (info as Record<string, unknown>).profit,
    ...((info as Record<string, unknown>).bookPrice != null ? { bookPrice: (info as Record<string, unknown>).bookPrice } : {}),
    ...((info as Record<string, unknown>).bookOdds != null ? { bookOdds: (info as Record<string, unknown>).bookOdds } : {}),
    ...((info as Record<string, unknown>).balance != null ? { balance: (info as Record<string, unknown>).balance } : {}),
    ...((info as Record<string, unknown>).totalProfit != null ? { totalProfit: (info as Record<string, unknown>).totalProfit } : {}),
    playerId: (info as Record<string, unknown>).playerId,
  } satisfies PfUserSubmitSellInfo;
}
