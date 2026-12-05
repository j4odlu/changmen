/** Existing JavaScript upstream HTTP boundary; successful payloads are not schema-validated. */
export declare function predictFunApiHeaders(extra?: unknown): Record<string, unknown>;
export declare function predictFunGet(path?: unknown): Promise<unknown>;
export declare function predictFunGetAuth(path?: unknown, jwt?: unknown): Promise<unknown>;
export declare function predictFunPost(path?: unknown, body?: unknown, jwt?: unknown): Promise<unknown>;
export declare function fetchPredictMarket(marketId?: unknown): Promise<unknown>;
export declare function fetchPredictOrderbook(marketId?: unknown): Promise<unknown>;
