import type * as entry from "./sport_venue_ingest.js";
import * as native from "./sport_venue_projection.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const result: { matches: entry.SportVenueMatchRow[]; bets: entry.SportVenueBetRow[] } = native.clientMatchDtosToSportVenueRows("football", Object.freeze([{ ID: "1", Bets: [{ Sources: { OB: { HomeOdds: "1.9" } } }] }]));
const pair: string | null = native.sportPairKey("A", "B", "1700000000000");
const id: number = native.sportMergedMatchId("baseball", pair);
const normalized: string = native.normTeamName({ toString: () => "A" });
const bucket: number = native.startTimeBucket(null);
// @ts-expect-error Team source values retain their raw representation.
const name: string = result.matches[0].teams[0].name;
// @ts-expect-error Projection rows have no database-generated match ID.
const matchId: number = result.matches[0].match_id;
// @ts-expect-error Source lists must remain arrays.
native.clientMatchDtosToSportVenueRows("football", {});
void [boundary, reverse, result, pair, id, normalized, bucket, name, matchId];
