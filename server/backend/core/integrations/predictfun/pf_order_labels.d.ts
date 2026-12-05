export interface PfOrderLabels { match: string; bet: string; item: string }
export interface PfMarketLabelInput { marketId?: unknown; tokenId?: unknown }
export interface PfOrderLabelInput extends PfMarketLabelInput { match?: unknown; bet?: unknown; item?: unknown; fromClient?: unknown }
export declare function isBarePfMatchLabel(s?: unknown): boolean;
export declare function extractPfMarketIdHint(match?: unknown, pfMarketId?: unknown): string;
export declare function isBarePfItemLabel(s?: unknown, tokenId?: unknown): boolean;
export declare function isBarePfBetLabel(s?: unknown): boolean;
export declare function labelsFromPredictFunMarketIndex(input?: PfMarketLabelInput): PfOrderLabels | null;
export declare function resolvePfOrderLabels(input?: PfOrderLabelInput): PfOrderLabels;
export declare function pfSellItemLabel(buyItem?: unknown): string;
