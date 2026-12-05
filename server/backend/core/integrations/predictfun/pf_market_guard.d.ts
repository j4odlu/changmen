export type PfMarketTradableResult = { ok: true } | { ok: false; msg: string };
export declare function assertPredictMarketTradable(market?: unknown): PfMarketTradableResult;
