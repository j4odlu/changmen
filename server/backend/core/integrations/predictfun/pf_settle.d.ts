export type PfMarketOutcome = "win" | "lose";
export interface PfMarketOutcomeInput { onChainId?: unknown; status?: unknown }
export interface PfResolvedMarketInput { status?: unknown; outcomes?: unknown }
export interface PfSettlementOptions { shares?: unknown; bookPrice?: unknown }
export interface PfWinPayoutInput extends PfSettlementOptions { stakeUsdt?: unknown }
export type PfSettlementResult = { status: "win"; money: number; balanceDelta: number; payout: number } | { status: "lose"; money: number; balanceDelta: 0; payout: 0 };
export declare function truncateShareUsdt(n?: unknown): number;
export declare function resolvePfMarketOutcome(market?: PfResolvedMarketInput | null, tokenId?: unknown): PfMarketOutcome | null;
export declare function resolvePfWinPayoutUsdt(input?: PfWinPayoutInput | null): number;
export declare function computePfSettlement(betMoney: unknown, opts: unknown, result: PfMarketOutcome): PfSettlementResult;
