export type PfPriceLevel = [number, number];
export interface PfRawOrderbook { asks?: unknown; bids?: unknown; marketId?: unknown; updateTimestampMs?: unknown }
export interface PfOutcomeTokenInput { onChainId?: unknown; name?: unknown; indexSet?: unknown }
export interface PfOutcomeBookOptions { isYesOutcome?: unknown; decimalPrecision?: unknown }
export interface PfOutcomeOrderbook { marketId?: unknown; updateTimestampMs?: unknown; asks: PfPriceLevel[]; bids: PfPriceLevel[] }
export interface PfBookMarketInput { outcomes?: unknown; decimalPrecision?: unknown }
export declare function getPredictComplement(price?: unknown, decimalPrecision?: unknown): number;
export declare function isPredictYesOutcomeToken(tokenId?: unknown, outcomes?: unknown): boolean;
export declare function orderbookForOutcomeBuy(yesBook?: PfRawOrderbook | null, opts?: PfOutcomeBookOptions | null): PfOutcomeOrderbook;
export declare function bestAskFromPredictBook(book?: PfRawOrderbook | null): number;
export declare function bestBidFromPredictBook(book?: PfRawOrderbook | null): number;
export declare function filterAsksByMaxPrice<T extends readonly unknown[]>(asks?: readonly T[] | null, maxPrice?: unknown): T[];
export declare function assertPredictFokBuyDepth(asks?: unknown, apiBetMoney?: unknown): void;
export declare function filterBidsByMinPrice<T extends readonly unknown[]>(bids?: readonly T[] | null, minPrice?: unknown): T[];
export declare function executableBuyBook(yesBook?: PfRawOrderbook | null, market?: PfBookMarketInput | null, tokenId?: unknown): PfOutcomeOrderbook;
export declare function executableSellBook(yesBook?: PfRawOrderbook | null, market?: PfBookMarketInput | null, tokenId?: unknown): PfOutcomeOrderbook;
