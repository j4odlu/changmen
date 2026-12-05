import { fetchMatcherRdsSnapshot, invalidateMatcherRdsSnapshot, getMatcherRdsSnapshotCacheStats, mergePlatformMatchesSnapshot, mergeBetsSnapshotRdsTruth, enrichMatchesRawWithDbBindings } from "@changmen/matcher/ops/rds_snapshot_cache.js";
import type { MatcherRdsSnapshot, PlatformMatchesSnapshot, ReadonlyPlatformMatchesSnapshot, SnapshotBinding } from "../ops/rds_snapshot_cache.ts";
import type { OptionalIdentityId } from "@changmen/match-identity/types";

const input = { OB: [{ SourceMatchID: "o", ClientMatchId: 7 }] } as const;
const merged: ReadonlyPlatformMatchesSnapshot = mergePlatformMatchesSnapshot(input, input);
const id: OptionalIdentityId = merged.OB?.[0]?.ClientMatchId;
const bets = mergeBetsSnapshotRdsTruth({ "OB:o": { bets: [1] } }, {}, input);
const pending: Promise<MatcherRdsSnapshot> = fetchMatcherRdsSnapshot();
const mutable: PlatformMatchesSnapshot = { OB: [{ SourceMatchID: "o" }] };
const links: ReadonlyMap<number, readonly SnapshotBinding[]> = new Map([[7, [{ platform: "OB", source_match_id: "o" }]]]);
const enriched: PlatformMatchesSnapshot = enrichMatchesRawWithDbBindings(mutable, links);
invalidateMatcherRdsSnapshot(null);
invalidateMatcherRdsSnapshot(["clientMatches"]);
const hits: number | undefined = getMatcherRdsSnapshotCacheStats()[0]?.hits;
// @ts-expect-error Enrichment writes array slots and requires a mutable snapshot.
enrichMatchesRawWithDbBindings(input, links);
// @ts-expect-error Invalidation keys are textual names.
invalidateMatcherRdsSnapshot([7]);
// @ts-expect-error Raw platform snapshots contain row arrays, not keyed row buckets.
mergePlatformMatchesSnapshot({ OB: { o: { SourceMatchID: "o" } } }, {});
// @ts-expect-error Cached bets remain opaque until their own domain shape is narrowed.
bets["OB:o"].bets;
void [id, pending, enriched, hits];
