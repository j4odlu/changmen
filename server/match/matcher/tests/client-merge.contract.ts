import { mergeClientMatches, previewMergeClientMatches } from "../ops/merge_client_matches.ts";
import type { ClientMatchMergeConflict, MergeClientMatchesInput, MergeClientMatchesResult, PreviewMergeClientMatchesResult } from "../ops/merge_client_matches.ts";
import type { PlatformMatchIds } from "@changmen/match-identity/types";

const input: MergeClientMatchesInput = { sourceClientMatchId: "7", targetClientMatchId: 8 };
const preview: Promise<PreviewMergeClientMatchesResult> = previewMergeClientMatches(input);
const merged: Promise<MergeClientMatchesResult> = mergeClientMatches(input);
async function check(): Promise<void> {
  const result = await preview;
  const sourceId: number = result.sourceClientMatchId;
  const maps: PlatformMatchIds = result.source.matchs;
  const conflicts: ClientMatchMergeConflict[] = result.conflicts;
  const final = await merged;
  const ok: true = final.ok;
  const matchCount: number = final.matchMerge.matchCount;
  // @ts-expect-error Preview has no write/composition result.
  result.matchMerge;
  // @ts-expect-error Conflict IDs have already been converted to strings.
  const conflictId: number | undefined = result.conflicts[0]?.sourceMatchId;
  // @ts-expect-error View exposes existing bindings without granting mutation.
  result.source.matchs.OB = "replacement";
  void [sourceId, maps, conflicts, ok, matchCount, conflictId];
}
// @ts-expect-error Both IDs are required; conversion remains at the runtime boundary.
mergeClientMatches({ sourceClientMatchId: 7 });
// @ts-expect-error Destructured options are required.
previewMergeClientMatches();
void check;
