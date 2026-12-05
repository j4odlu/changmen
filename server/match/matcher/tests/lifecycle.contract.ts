import type { LifecycleClientRow } from "../lib/match_lifecycle.ts";
import { buildEndedSourceOwners, isEndedClientMatch, matchingPlatformSources } from "../lib/match_lifecycle.ts";

// Compile-only: views preserve source metadata while reading immutable snapshots.
const rows: readonly LifecycleClientRow[] = [
  { id: "7", ended_at: 0, matchs: { OB: "o", PB: 0 } },
  { ID: "8", endedAt: null, Matchs: { OB: "o" } },
];
const input = { OB: { key: { SourceMatchID: "o", ClientMatchId: "8", metadata: { version: 7 } } } } as const;
const view = matchingPlatformSources(input, rows);
const version: number = view.OB!.key!.metadata.version;
const sourceId: string = view.OB!.key!.SourceMatchID;
const boundId: string = view.OB!.key!.ClientMatchId;
const array = [{ source_match_id: "o", ClientMatchId: 8, metadata: { tag: "collector" } }] as const;
const arrayView = matchingPlatformSources({ OB: array }, rows);
const tag: string = arrayView.OB!["0"]!.metadata.tag;
const keyFallback = matchingPlatformSources({ OB: { o: {} } }, rows);
const owners: Map<string, number> = buildEndedSourceOwners(rows);
const ended: boolean = isEndedClientMatch(undefined);
isEndedClientMatch(null);
isEndedClientMatch({ ended_at: false });
buildEndedSourceOwners(null);
matchingPlatformSources(null, undefined);
// @ts-expect-error Source slots retain scalar IDs rather than platform objects.
buildEndedSourceOwners([{ id: 7, matchs: { OB: { id: "o" } } }]);
// @ts-expect-error Owner traversal reads actual row objects.
buildEndedSourceOwners([null]);
// @ts-expect-error Match buckets contain platform rows rather than primitive IDs.
matchingPlatformSources({ OB: { o: "o" } }, rows);
// @ts-expect-error The generated buckets are keyed objects, including array inputs.
const wrongArray: readonly typeof array[number][] = arrayView.OB;
void [version, sourceId, boundId, tag, keyFallback, owners, ended, wrongArray];
