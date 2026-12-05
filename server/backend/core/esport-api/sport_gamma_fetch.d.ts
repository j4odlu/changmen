/** Public JS boundary for the shared Gamma engine; parsing, I/O and cache policy remain in that engine. */
export interface SportGammaRuntime extends Record<string, unknown> { forceRefresh?: unknown }
export interface SportGammaOptions {
  sportKey: string | string[]; gameCode: string;
  tagIds?: string[]; defaultSeriesIds?: string[]; idBase?: number; cacheKey?: string; logTag?: string;
  leagueGameCodes?: string[]; leagueAliases?: Record<string, string>; lineMarkets?: boolean;
  pastMs?: number; futureMs?: number; preferUpcoming?: boolean; liveBudgetMs?: number;
}
/** Saved snapshots retain their raw rows until the existing engine projection/filtering rules run. */
export declare function fetchSportAsClientMatchDtos(options: SportGammaOptions, runtime?: SportGammaRuntime): Promise<unknown[]>;
export declare function clearSportGammaCache(cacheKey?: unknown): void;
