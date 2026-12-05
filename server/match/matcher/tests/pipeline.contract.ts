import { composeFromSnapshot, resolveAndProject, resolveMatchIdsForWrite, runEndPass, runMatchPass } from "../compose/pipeline.ts";
import type { ClientMatchIdentityAdapter } from "@changmen/match-identity/types";
import type { MatchPassResult, PipelineSnapshot, ResolveAndProjectResult } from "../types/pipeline.ts";
import type { RefreshMatchRow } from "../types/refresh-matches.ts";
const snapshot: PipelineSnapshot = { matches: {}, bets: {}, timers: {}, clientRows: [], alignClientRows: [], platformBindingsByClientId: new Map() };
const composed = composeFromSnapshot(snapshot);
const match: MatchPassResult = runMatchPass(composed.list, snapshot, { allowExistingSingle: true });
const refreshRows: RefreshMatchRow[] = match.info;
const ids: Set<number> = match.processedActiveIds;
const metadata = { ID: 7, Matchs: {}, metadata: { tag: "preserved" } } as const;
const end = runEndPass([metadata], snapshot);
const tag: "preserved" = end.info[0].metadata.tag;
const endedTag: "preserved" = end.endedRows[0].metadata.tag;
const adapter: ClientMatchIdentityAdapter = { fetchClientMatchIndex: async () => [], findClientMatchIdByMergeKey: async () => null, insertClientMatchStub: async () => 101 };
const pending: Promise<ResolveAndProjectResult> = resolveAndProject(composed.list, snapshot, { allowInsert: true, adapter });
resolveMatchIdsForWrite(match.info, snapshot, { adapter, existingIdKeyIndex: match.existingIdKeyIndex });
// @ts-expect-error Pipeline snapshots require per-platform match buckets.
composeFromSnapshot({ matches: 7 });
// @ts-expect-error Existing-single is a boolean option.
runMatchPass([], snapshot, { allowExistingSingle: "true" });
// @ts-expect-error Write adapters must implement the identity port.
resolveMatchIdsForWrite([], snapshot, { adapter: {} });
// @ts-expect-error Match returns processing metadata; End alone partitions ended rows.
match.endedRows;
// @ts-expect-error End's row metadata remains the input literal type.
const invalid: number = end.info[0].metadata.tag;
void [refreshRows, ids, tag, endedTag, pending, invalid];
