export interface FootballBetInput {
  MarketCode?: unknown;
  Name?: unknown;
  Line?: unknown;
  Map?: unknown;
  HomeName?: unknown;
  AwayName?: unknown;
}
export interface FootballMatchInput {
  Title?: unknown;
  StartTime?: unknown;
  Bets?: readonly (FootballBetInput | null | undefined)[] | null;
}
export const UNKNOWN_FOOTBALL_GAME: "unknown_fb";
export const FOOTBALL_LIST_FUTURE_MS: number;
export const FOOTBALL_LIST_PAST_MS: number;
export const FOOTBALL_LEAGUE_CODES: string[];
export const FOOTBALL_FALLBACK_GAMES: Set<unknown>;
export const FOOTBALL_PM_SPORT_ALIASES: Record<string, string>;
export const FOOTBALL_OB_TOURNAMENT_ALIASES: Record<string, string>;
export const MARKET_MONEYLINE: "moneyline";
export const MARKET_SPREADS: "spreads";
export const MARKET_TOTALS: "totals";
export function sportStartInWindow(startTime: unknown, pastMs: unknown, futureMs: unknown, now?: number): boolean;
export function cropSportMatchListWindow(list: unknown, pastMs: unknown, futureMs: unknown, now?: number): unknown[];
export function mapObFootballTournamentToGame(tournamentId: unknown): string | null;
export function footballPmSportFetchKeys(): string[];
export function mapPmFootballSportToGame(sport: unknown): string | null;
export function encodeSportBetId(matchId: unknown, betSeq: unknown): number;
export function sportHourBucket(startTimeMs: unknown): number;
export function stripFootballHandicapSuffix(name: unknown): string;
export function isFootballOutcomeLabelName(name: unknown): boolean;
export function isFootballTotalsMarketCode(code: unknown): boolean;
export function parseFootballTitleTeams(title: unknown): { home: string; away: string } | null;
export function sanitizeFootballMatchList(list: Iterable<FootballMatchInput | null | undefined> | null | undefined): FootballMatchInput[];
export function baseFootballEventTitle(title: unknown): string;
export function isFootballSiblingEventTitle(title: unknown): boolean;
export function parseMarketLine(raw: unknown): number | null;
export function parseLineFromTitle(title: unknown): number | null;
export function marketBetKey(marketCode: unknown, line: unknown): string;
export function displayBetName(marketCode: unknown, line: unknown): string;
export function pickMainSpreadLine(lines: readonly unknown[] | null | undefined): number | null;
export function pickMainTotalLine(lines: readonly unknown[] | null | undefined): number | null;
export function selectFootballDisplayBets<T extends FootballBetInput>(bets: readonly T[] | null | undefined): T[];
export function orientSpreadLine(line: unknown, flipped: unknown): number | null;
export function resolveFootballLeagueFromText(text: unknown): string | null;
