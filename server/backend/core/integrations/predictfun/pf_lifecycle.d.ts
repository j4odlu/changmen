export type UserPfSellState = 'open' | 'closed' | 'settled';
export type InternalPfSellState = UserPfSellState | 'closing' | '';
export type PfLedgerState = 'pending_credit' | 'credited' | '';
export interface PfUserSignedPatch { pfUserSigned?: true }
export type PfBuyForSellDecision =
  | { ok: false; msg: string }
  | { ok: true; action: 'resume_credit' }
  | { ok: true; action: 'resume_closing'; sellHash: string }
  | { ok: true; action: 'sell'; marketId: string; tokenId: string; holdShares: number };
export function isPfUserSignedOrder(raw?: unknown): boolean;
export function pfUserSignedSavePatch(row?: unknown): PfUserSignedPatch;
export function readInternalPfSellState(raw?: unknown): InternalPfSellState;
export function readPfLedgerState(raw?: unknown): PfLedgerState;
export function readPfPendingCreditUsdt(raw?: unknown): number;
export function toUserPfSellState(raw?: unknown): UserPfSellState | undefined;
export function isPfSellBlockedForSettle(raw?: unknown): boolean;
export function isPfSellClosing(raw?: unknown): boolean;
export function isPfPositionTerminalForUser(raw?: unknown): boolean;
export function evaluatePfBuyForSell(buy?: unknown): PfBuyForSellDecision;
