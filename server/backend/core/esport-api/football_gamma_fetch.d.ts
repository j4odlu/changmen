import type { SportGammaOptions, SportGammaRuntime } from "./sport_gamma_fetch.js";
export interface FootballGammaOptions extends SportGammaOptions {
  sportKey: string[]; tagIds: string[]; leagueGameCodes: string[]; leagueAliases: Record<string, string>;
  lineMarkets: boolean; idBase: number; cacheKey: string; logTag: string;
  pastMs: number; futureMs: number; preferUpcoming: boolean; liveBudgetMs: number;
}
export declare const FOOTBALL_OPTS: FootballGammaOptions;
export declare const FOOTBALL_CACHE_KEY: string;
export declare function readPmFootballCollectorSnapshot(): unknown[];
export declare function fetchFootballAsClientMatchDtos(runtime?: SportGammaRuntime): Promise<unknown[]>;
export declare function clearFootballMatchCache(): void;
