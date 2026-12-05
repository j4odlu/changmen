export interface PfPendingCreditRecovery {creditedCount: number; creditedUsdt: number}
export type PfClosingRecovery = {buyOrderId: string; ok: true; info: unknown} | {buyOrderId: string; ok: false; msg: string};
export interface PfStuckRecoveryResult {pendingCredit: PfPendingCreditRecovery; closing: PfClosingRecovery[]}
export interface PfPendingCreditListing {orderId: string; pfSellState: unknown; pfPendingCreditUsdt: unknown; status: unknown}
export interface PfClosingListing {orderId: string; pfSellOrderId: unknown; pfHoldShares: unknown; status: unknown}
export interface PfStuckListingResult {pendingCredit: PfPendingCreditListing[]; closing: PfClosingListing[]}
export declare function recoverPfStuckOrdersForPlayer(playerId?: unknown, userId?: unknown): Promise<PfStuckRecoveryResult>;
export declare function listPfStuckOrdersForPlayer(playerId?: unknown, userId?: unknown): Promise<PfStuckListingResult>;
