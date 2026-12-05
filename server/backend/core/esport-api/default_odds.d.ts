export declare const DEFAULT_ODDS_FILE = "default_odds";
export type OddsStore = Record<string, unknown>;
export interface DefaultOddsSource { HomeOdds?: unknown; AwayOdds?: unknown }
export interface DefaultOddsBet {
  ID?: unknown; Map?: unknown; InitialHomeOdds?: unknown; InitialAwayOdds?: unknown;
  Sources?: Record<string, DefaultOddsSource> | null;
}
export interface DefaultOddsMatch {
  ID?: unknown; Bets?: readonly DefaultOddsBet[] | null;
  Matchs?: Record<string, unknown> | null; matchs?: Record<string, unknown> | null;
}
export type BuildOddsMatches = () => readonly DefaultOddsMatch[] | null | undefined | PromiseLike<readonly DefaultOddsMatch[] | null | undefined>;
export type ReadOddsStore = (name: string, fallback: OddsStore) => unknown;
export type WriteOddsStore = (name: string, store: OddsStore) => unknown;
export interface DefaultOddsApi {
  recordFromMatchList(matches: readonly DefaultOddsMatch[] | null | undefined): OddsStore;
  getMatchDefaultOdds(matchIds: readonly unknown[] | null | undefined, buildMatchList: BuildOddsMatches, fetchPlatformBets?: unknown): Promise<Record<string, number>>;
  /** Cached positive values retain their original type, including numeric strings. */
  getDefaultOddsSingle(betId: unknown, team: unknown, buildMatchList: BuildOddsMatches, fetchPlatformBets?: unknown): Promise<unknown>;
  readStore(): OddsStore;
}
export declare function createDefaultOddsApi(readJson: ReadOddsStore, writeJson: WriteOddsStore, options?: { writeDebounced?: unknown }): DefaultOddsApi;
