/** Declarations for the existing pure ledger calculations; no balance writes. */
export interface PfOrderSummary { settledPnl: number; openStake: number; orderCount: number; unsettle: number }
export type PfAvailableBalanceResult = { ok: false; msg: string; balance?: number } | { ok: true; balance: number };
export function summarizePfOrders(orders: unknown): PfOrderSummary;
export function roundUsdt(value: unknown): number;
export function balanceAfterStake(balance: unknown, stake: unknown): number;
export function assertPfAvailableBalance(balance: unknown, stake: unknown, options?: { label?: unknown }): PfAvailableBalanceResult;
