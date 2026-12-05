import type { PfOrderMapInput } from './pf_order_row.js';

/**
 * PredictFun RDS 订单行字段读取（纯函数，无 IO）
 */

import { roundUsdt } from "./pf_ledger.js";
import { readPfLedgerState } from "./pf_lifecycle.js";

export function rdsOrderKey(row?: unknown): string {
  return String((row as Record<string, unknown> | null | undefined)?.orderId ?? (row as Record<string, unknown> | null | undefined)?.OrderID ?? "").trim();
}

export function rdsOrderStatus(row?: unknown): unknown {
  return (row as Record<string, unknown> | null | undefined)?.status ?? (row as Record<string, unknown> | null | undefined)?.Status ?? "None";
}

export function rdsBetMoney(row?: unknown): number {
  return roundUsdt((row as Record<string, unknown> | null | undefined)?.betMoney ?? (row as Record<string, unknown> | null | undefined)?.BetMoney);
}

export function rdsPfHash(row?: unknown): string {
  return String((row as Record<string, unknown> | null | undefined)?.pfOrderHash ?? rdsOrderKey(row)).trim();
}

export function rdsPfApiOrderId(row?: unknown): string {
  return String((row as Record<string, unknown> | null | undefined)?.pfApiOrderId ?? "").trim();
}

/** 仅认已入账退款；reject + pending_credit 必须可重试 */
export function rdsAlreadyRefunded(row?: unknown): boolean {
  if ((row as Record<string, unknown> | null | undefined)?.pfRefundedAt != null)
    return true;
  if (readPfLedgerState(row) === "credited") {
    const st = String(rdsOrderStatus(row)).toLowerCase();
    if (st === "reject" || st === "return")
      return true;
  }
  return false;
}

export function rdsToMapInput(rdsRow?: unknown): PfOrderMapInput {
  return {
    orderId: rdsOrderKey(rdsRow),
    odds: (rdsRow as Record<string, unknown> | null | undefined)?.odds ?? (rdsRow as Record<string, unknown> | null | undefined)?.Odds,
    betMoney: rdsBetMoney(rdsRow),
    money: (rdsRow as Record<string, unknown> | null | undefined)?.money ?? (rdsRow as Record<string, unknown> | null | undefined)?.Money,
    createAt: (rdsRow as Record<string, unknown> | null | undefined)?.createAt ?? (rdsRow as Record<string, unknown> | null | undefined)?.CreateAt,
    match: (rdsRow as Record<string, unknown> | null | undefined)?.match ?? (rdsRow as Record<string, unknown> | null | undefined)?.Match,
    bet: (rdsRow as Record<string, unknown> | null | undefined)?.bet ?? (rdsRow as Record<string, unknown> | null | undefined)?.Bet,
    item: (rdsRow as Record<string, unknown> | null | undefined)?.item ?? (rdsRow as Record<string, unknown> | null | undefined)?.Item,
    link: (rdsRow as Record<string, unknown> | null | undefined)?.link ?? (rdsRow as Record<string, unknown> | null | undefined)?.Link,
    pfMarketId: (rdsRow as Record<string, unknown> | null | undefined)?.pfMarketId,
    pfTokenId: (rdsRow as Record<string, unknown> | null | undefined)?.pfTokenId,
    status: rdsOrderStatus(rdsRow),
    pfSellState: (rdsRow as Record<string, unknown> | null | undefined)?.pfSellState ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfSellState,
    pfSide: (rdsRow as Record<string, unknown> | null | undefined)?.pfSide ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfSide,
    pfBuyOrderId: (rdsRow as Record<string, unknown> | null | undefined)?.pfBuyOrderId ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfBuyOrderId,
    pfShares: (rdsRow as Record<string, unknown> | null | undefined)?.pfShares ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfShares,
    pfHoldShares: (rdsRow as Record<string, unknown> | null | undefined)?.pfHoldShares ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfHoldShares,
    pfNotionalUsdt: (rdsRow as Record<string, unknown> | null | undefined)?.pfNotionalUsdt ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfNotionalUsdt,
    pfFillCostUsdt: (rdsRow as Record<string, unknown> | null | undefined)?.pfFillCostUsdt ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfFillCostUsdt,
    pfBookPrice: (rdsRow as Record<string, unknown> | null | undefined)?.pfBookPrice ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfBookPrice,
    pfFeeAmountWei: (rdsRow as Record<string, unknown> | null | undefined)?.pfFeeAmountWei ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfFeeAmountWei,
    pfFeeType: (rdsRow as Record<string, unknown> | null | undefined)?.pfFeeType ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfFeeType,
    pfFeeUsdt: (rdsRow as Record<string, unknown> | null | undefined)?.pfFeeUsdt ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfFeeUsdt,
    pfFeeRateBps: (rdsRow as Record<string, unknown> | null | undefined)?.pfFeeRateBps ?? (rdsRow as Record<string, unknown> | null | undefined)?.PfFeeRateBps,
  };
}

/** @param {object[]} list @param {string} orderId */
export function findPfOrderInList<T>(list?: readonly T[] | null, orderId?: unknown): T | null {
  const want = String(orderId ?? "").trim();
  if (!want)
    return null;
  return (list || []).find((row) => {
    const id = rdsOrderKey(row);
    const hash = rdsPfHash(row);
    const apiId = rdsPfApiOrderId(row);
    return id === want || hash === want || (apiId && apiId === want);
  }) ?? null;
}
