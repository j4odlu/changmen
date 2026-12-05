import { alignUnmatchedToClientMatches, buildExistingClientIdKeyIndex, resolveClientMatchIdKey, resolveClientMatchNameKey, MERGE_ID_START_TIME_TOLERANCE_MS } from "../ops/align_unmatched_to_client.ts";
import type { AlignmentClientRow, AlignmentMatches, AlignmentStats } from "../types/alignment.ts";
import type { PlatformMatchInput } from "../compose/normalize/types.ts";

const row: PlatformMatchInput = { SourceMatchID: "s", SourceGameID: "1", Home: "Alpha", Away: "Beta", StartTime: 1_700_000_000_000 };
const matches: AlignmentMatches = { TF: { s: row }, PB: [row, null] };
const clients: readonly AlignmentClientRow[] = [{ id: 7, game_id: "3", start_time: 1_700_000_000_000, merge_key: "match:name:3:alpha:beta", matchs: {} }];
const stats: AlignmentStats = alignUnmatchedToClientMatches(matches, clients);
const reused: Map<string, number> = buildExistingClientIdKeyIndex(clients, matches);
const id: string | null = resolveClientMatchIdKey(clients[0], matches);
const name: string | null = resolveClientMatchNameKey(clients[0], matches);
const count: number = stats.alignedById;
const tolerance: number = MERGE_ID_START_TIME_TOLERANCE_MS;
alignUnmatchedToClientMatches(null, undefined);
// @ts-expect-error A client row carries its stored identity.
const missingId: AlignmentClientRow = { game_id: "3" };
// @ts-expect-error Platform buckets contain match rows, not source ID scalars.
alignUnmatchedToClientMatches({ TF: "s" }, clients);
// @ts-expect-error Reused client IDs have already been converted to numbers.
const textualId: string | undefined = reused.get("match:id:3:100:200");
// @ts-expect-error Stats do not expose or allocate replacement match rows.
stats.matches;
void [id, name, count, tolerance, missingId, textualId];
