import type { EndedMatchRow, EndedPmSportSnapshot } from "../compose/shape/ended_filter.ts";
import {
  allMapBetsClosed, allPlatformSourcesGone, buildEndedAtByClientId,
  buildEndedPmSportByPolymarketLink, buildEndedSourceTombstones, buildPmSportByClientId,
  filterActiveClientMatches, isClientMatchEnded, isClientMatchPmEnded, pmSportMatchesLink,
} from "../compose/shape/ended_filter.ts";
import { buildEndedSourceOwners, isEndedClientMatch, matchingPlatformSources } from "../lib/match_lifecycle.ts";

// Compile-only: frozen inputs remain readable and partitions retain caller metadata.
const rows = [{ ID: "7", StartTime: "1800000000000", Matchs: { OB: "o", Polymarket: "p" }, metadata: { version: 7 }, Bets: [{ Map: "1", Sources: { OB: { Status: "Locked" } } }] }] as const;
const matches = { OB: { o: { SourceMatchID: "o", IsLive: "2", tag: "collector" } } } as const;
const pm = { slug: "p", ended: true } as const;
const partition = filterActiveClientMatches(rows, { platformMatches: matches, now: 1800000000000, pmSportByClientId: new Map([[7, pm]]) });
const metadata: number = partition.list[0]!.metadata.version;
const endedMetadata: number = partition.endedList[0]!.metadata.version;
const withNull = filterActiveClientMatches([rows[0], null, undefined], {});
const nullable: typeof rows[0] | null | undefined = withNull.list[0];
filterActiveClientMatches(null);
filterActiveClientMatches(undefined);
const closed: boolean = allMapBetsClosed(rows[0].Bets);
const gone: boolean = allPlatformSourcesGone(rows[0].Matchs, matches);
const ended: boolean = isClientMatchEnded(rows[0], matches, null, 1800000000000, pm);
isClientMatchEnded(undefined, undefined, undefined);
isClientMatchPmEnded({ start_time: "1800000000", matchs: { Polymarket: "p" }, PmSport: pm });
pmSportMatchesLink(0, { id: 0 });
const stored: readonly EndedMatchRow[] = [{ id: "7", ended_at: 0, matchs: { Polymarket: "p" }, pm_sport: pm }];
const pmById: Map<number, object> = buildPmSportByClientId(stored);
buildPmSportByClientId(new Map<unknown, unknown>([[NaN, pm]]));
const endedById: Map<number, unknown> = buildEndedAtByClientId(stored);
buildEndedAtByClientId(new Map([[7, stored[0]]]));
const history: EndedPmSportSnapshot | undefined = buildEndedPmSportByPolymarketLink(stored).get("p");
const endedAt: number | undefined = history?._endedAt;
const tombstones: Set<string> = buildEndedSourceTombstones(stored);
const owners: Map<string, number> = buildEndedSourceOwners(stored);
const lifecycleEnded: boolean = isEndedClientMatch(null);
const runtimeView = matchingPlatformSources(matches, stored);
const tag: string = runtimeView.OB!.o!.tag;
// @ts-expect-error Bet rows must retain their array shape.
allMapBetsClosed({});
// @ts-expect-error Platform links contain scalar source IDs.
allPlatformSourcesGone({ OB: { id: "o" } }, matches);
// @ts-expect-error Explicit null context still throws during destructuring.
filterActiveClientMatches(rows, null);
// @ts-expect-error Source-owner traversal requires actual row objects.
buildEndedSourceTombstones([null]);
// @ts-expect-error Normalized current-time inputs are numeric.
isClientMatchEnded(rows[0], matches, null, "1800000000000");
void [metadata, endedMetadata, nullable, closed, gone, ended, pmById, endedById, endedAt, tombstones, owners, lifecycleEnded, tag];
