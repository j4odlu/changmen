import type * as entry from "./sport_football_markets.js";
import * as native from "./football_market_policy.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const rows = Object.freeze([{ MarketCode: "spreads", Line: "1.5", sourceId: 7 }]);
const selected: { MarketCode: string; Line: string; sourceId: number }[] = native.selectFootballDisplayBets(rows);
const rawRows: unknown[] = native.cropSportMatchListWindow([{ StartTime: "100" }, null], "10", "20", 100);
const sanitized: entry.FootballMatchInput[] = native.sanitizeFootballMatchList([{ Title: "A vs B", Bets: [{ HomeName: 1 }] }]);
const parsed: { home: string; away: string } | null = native.parseFootballTitleTeams("A vs B");
const line: number | null = native.parseMarketLine({ toString: () => "(-1.5)" });
const league: string | null = native.resolveFootballLeagueFromText("中超");
native.FOOTBALL_PM_SPORT_ALIASES.custom = "epl";
native.FOOTBALL_FALLBACK_GAMES.add({ raw: true });
// @ts-expect-error Parsed lines may be absent.
const absent: number = line;
// @ts-expect-error Raw match fields are not normalized by sanitization.
const title: string = sanitized[0].Title;
// @ts-expect-error Window filtering does not validate the shape of retained rows.
const normalizedRows: { StartTime: number }[] = rawRows;
// @ts-expect-error Bet containers must remain arrays.
native.selectFootballDisplayBets({ MarketCode: "spreads" });
// @ts-expect-error Numeric lines are not required on raw input bets.
const normalizedLine: number = selected[0].Line;
void [boundary, reverse, selected, rawRows, sanitized, parsed, line, league, absent, title, normalizedRows, normalizedLine];
