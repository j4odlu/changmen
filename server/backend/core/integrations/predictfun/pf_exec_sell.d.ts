/** Existing JS sell implementation; the result is deliberately opaque at the recovery boundary. */
export interface PfSellInLockInput {playerId: unknown; userId: unknown; buyOrderId: unknown}
export declare function executePfSellInLock(input: PfSellInLockInput): Promise<unknown>;
