import { refreshExistingMatches } from "../compose/refresh_matches.ts";
import type { RefreshBet, RefreshMatchRow, RefreshOptions, RefreshSnapshot } from "../types/refresh-matches.ts";

const bet: RefreshBet = { Map: 0, Sources: { OB: { BetID: "bet", HomeID: "h", AwayID: "a", HomeOdds: 1.8, AwayOdds: 2 } } };
const rows: readonly RefreshMatchRow[] = [{ ID: 7, Title: "Alpha vs Beta", Matchs: { OB: "o" }, Bets: [bet] }];
const snapshot: RefreshSnapshot = { matches: { OB: { o: { SourceMatchID: "o" } } }, clientRows: [{ id: 7, matchs: { OB: "o" }, bets: [bet] }], timers: {}, bets: {} };
const opts: RefreshOptions = { endedIds: ["7"], stickyOrientation: true, allowExistingSingle: false, hostOption: { opaque: true } };
const refreshed: RefreshMatchRow[] = refreshExistingMatches(rows, snapshot, opts);
const id: unknown = refreshed[0]?.ID;
const source: unknown = refreshed[0]?.Bets[0]?.Sources?.OB;
// @ts-expect-error Results are synchronous rows rather than a scheduled Promise.
const pending: Promise<RefreshMatchRow[]> = refreshExistingMatches(rows, snapshot);
// @ts-expect-error Current projected rows carry the platform links and bet collection.
refreshExistingMatches([{ ID: 7 }], snapshot);
// @ts-expect-error Ended IDs must be an iterable array for the existing .map call.
refreshExistingMatches(rows, snapshot, { endedIds: "7" });
// @ts-expect-error Current bet rows carry their Map field, not numeric shorthand.
refreshExistingMatches([{ ID: 7, Matchs: {}, Bets: [0] }], snapshot);
void [id, source, pending];
