import type { RemovedPfChangmenFeeConfig } from './pf_changmen_fee_config.js';

/**
 * Changmencodefee 已随会员中转下线：读写恒为 0，不再落盘计费。
 */
export function clampPfChangmenFeeRateBps(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 0)
    return 0;
  return Math.min(10_000, Math.floor(v));
}

/** @returns {{ buyFeeRateBps: number, sellFeeRateBps: number, updatedAt?: number, removed: true }} */
export function getPfChangmenFeeConfig(): RemovedPfChangmenFeeConfig {
  return { buyFeeRateBps: 0, sellFeeRateBps: 0, removed: true };
}

export function savePfChangmenFeeConfig(_body: unknown = {}): RemovedPfChangmenFeeConfig {
  return getPfChangmenFeeConfig();
}

export function resolvePfChangmenBuyFeeRateBps(): 0 {
  return 0;
}

export function resolvePfChangmenSellFeeRateBps(): 0 {
  return 0;
}

/** @deprecated 使用 resolvePfChangmenBuyFeeRateBps / Sell */
export function resolvePfChangmenFeeRateBps(): 0 {
  return 0;
}
