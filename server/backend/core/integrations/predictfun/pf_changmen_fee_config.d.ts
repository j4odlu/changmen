/** Existing removed fee API; this declaration adds no implementation. */
export interface RemovedPfChangmenFeeConfig { buyFeeRateBps: 0; sellFeeRateBps: 0; removed: true }
export function clampPfChangmenFeeRateBps(value: unknown): number;
export function getPfChangmenFeeConfig(): RemovedPfChangmenFeeConfig;
export function savePfChangmenFeeConfig(body?: unknown): RemovedPfChangmenFeeConfig;
export function resolvePfChangmenFeeRateBps(): 0;
export function resolvePfChangmenBuyFeeRateBps(): 0;
export function resolvePfChangmenSellFeeRateBps(): 0;
