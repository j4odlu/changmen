/** Existing JS settlement orchestration; this declaration adds no runtime behavior. */
export interface PfSettlementStats {settled: number; wins: number; losses: number; balanceDelta: number}
export declare function settleResolvedPfOrdersForPlayer(playerId?: unknown, userId?: unknown): Promise<PfSettlementStats>;
