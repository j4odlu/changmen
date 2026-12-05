import { applyPlatformBindings, bindingCompatibleWithRow, clusterByGbThenName, MIN_PLATFORMS } from "../compose/cluster/merge_clusters.ts";
import type { ClusterBindingResult, ClusterBindings, ClusterRow } from "../types/clusters.ts";
import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";

const matches: PlatformMatchBuckets = { OB: { o: { SourceMatchID: "o", SourceGameID: "257578064923863" } }, RAY: [{ SourceMatchID: "r", SourceGameID: "140" }] };
const bindings: ClusterBindings = new Map([[7, [{ platform: "RAY", source_match_id: "r" }]]]);
const list: ClusterRow[] = [{ ID: 7, Matchs: { OB: "o" } }];
const grouped: ClusterRow[] = clusterByGbThenName(matches, [{ id: 7, matchs: { OB: "o", RAY: "r" } }], { pbRotnumCollapse: false });
const bound: ClusterBindingResult = applyPlatformBindings(list, bindings, matches);
const sameTeams: boolean = bindingCompatibleWithRow({ Matchs: { OB: "o" } }, "RAY", "r", matches);
const skipped: number = bound.skippedBindings;
const minimum: number = MIN_PLATFORMS;
// @ts-expect-error Bindings are grouped by client ID in a Map.
applyPlatformBindings(list, { 7: [{ platform: "RAY", source_match_id: "r" }] }, matches);
// @ts-expect-error Platform links cannot be replaced with textual shorthand.
applyPlatformBindings([{ ID: 7, Matchs: "OB:o" }], bindings, matches);
// @ts-expect-error PB collapse is an explicit boolean option.
clusterByGbThenName(matches, [], { pbRotnumCollapse: "0" });
// @ts-expect-error Clustering is synchronous.
const pending: Promise<ClusterRow[]> = grouped;
void [bound, sameTeams, skipped, minimum, pending];
