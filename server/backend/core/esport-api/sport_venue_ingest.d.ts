export interface SportSourceInput extends Record<string, unknown> {
  Type?: unknown; BetID?: unknown; HomeID?: unknown; AwayID?: unknown;
  HomeOdds?: unknown; AwayOdds?: unknown; Status?: unknown;
}
export interface SportBetInput extends Record<string, unknown> {
  Sources?: Record<string, SportSourceInput | null | undefined> | null;
  ID?: unknown; Map?: unknown; MarketCode?: unknown; Line?: unknown; Name?: unknown; HomeName?: unknown; AwayName?: unknown;
}
export interface SportMatchInput extends Record<string, unknown> {
  ID?: unknown; Game?: unknown; StartTime?: unknown;
  Matchs?: Record<string, unknown> | null; Bets?: readonly SportBetInput[] | null;
}
export interface SportVenueMatchRow {
  sport: string; venue: string; source_match_id: string; match_id: null;
  source_game_id: string | null; start_time: number | null;
  home_id: string | null; home: string; away_id: string | null; away: string;
  teams: { name: unknown; id: unknown }[]; synced_at: number;
}
export interface SportVenueBetRow {
  sport: string; venue: string; source_match_id: string; source_bet_id: string;
  map: number; market_code: string; line: number | null; bet_name: string;
  home_odds: number; away_odds: number; is_locked: boolean;
  source_home_id: string | null; source_away_id: string | null; updated_at: number;
}
export declare function clientMatchDtosToSportVenueRows(sport: unknown, list: readonly SportMatchInput[] | null | undefined): { matches: SportVenueMatchRow[]; bets: SportVenueBetRow[] };
export declare function sportMergedMatchId(sport: unknown, mergeKey: unknown): number;
export declare function normTeamName(name: unknown): string;
export declare function startTimeBucket(ms: unknown): number;
export declare function sportPairKey(home: unknown, away: unknown, startTimeMs: unknown): string | null;
