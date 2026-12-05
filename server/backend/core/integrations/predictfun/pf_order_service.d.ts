export declare function isValidPredictClobPrice(value?: unknown): boolean;
export declare function weiToDecimal18(wei?: unknown): number;
export declare function decimal18ToWei(amount?: unknown): bigint;
export declare function isPredictFunOrderAccepted(result?: unknown): boolean;
export declare function estimatePfSharesWei(betMoney?: unknown, bookPrice?: unknown): bigint;
/** Existing JS execution/locking boundary; only the five pure functions above are migrated. */
export declare function withHouseOrderLock<T>(fn: () => T): Promise<Awaited<T>>;
export declare function estimateHouseMarketBuyMakerUsdt(params: Record<string, unknown>): Promise<unknown>;
export declare function _resetHouseSignerCacheForTests(): void;
export declare function _resetExecutableBuyCacheForTests(): void;
export declare function warmPfHouseSession(): Promise<{ok: false; skipped: true; removed: true}>;
export interface PfExecutableBuyInput {tokenId?: unknown; marketId?: unknown; detectionOdds?: unknown; maxPrice?: unknown; apiBetMoney?: unknown}
export declare function resolveExecutableBuy(params: PfExecutableBuyInput): Promise<unknown>;
export declare function createAndSubmitHouseMarketBuy(params: Record<string, unknown>): Promise<unknown>;
export declare function createAndSubmitHouseMarketSell(params: Record<string, unknown>): Promise<unknown>;
export declare function prepareHouseSigner(): Promise<unknown>;
export declare const REUSE_BOOK_MAX_AGE_MS: number;
