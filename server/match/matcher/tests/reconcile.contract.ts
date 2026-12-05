import { attachOrphans, mergeClustersByName, reconcileClustersByName, AMBIGUOUS_ATTACH_GAP_MS } from "../compose/cluster/reconcile_by_name.ts";
import type { ReconcileEntry, ReconcileResult, ReconcileRow, ReconcileStats } from "../types/reconcile.ts";
import type { PlatformEntry } from "../compose/normalize/types.ts";

const rows: ReconcileRow[] = [{ Matchs: { OB: "o" }, Title: "Alpha vs Beta", StartTime: 1_800_000_000_000, GameID: "3" }];
const entries: readonly ReconcileEntry[] = [{ platform: "IA", sourceMatchId: "i", rowKey: "IA:i", homeN: "alpha", awayN: "beta", homeName: "Alpha", awayName: "Beta", homeGb: null, awayGb: null, startMs: 1_800_000_000_000, gameCode: "cs2", Game: "CS2", GameID: "3", BO: 3 }];
const byKey: ReadonlyMap<string, ReconcileEntry> = new Map(entries.map(e => [e.rowKey, e]));
const stats: ReconcileStats = { attached: 0, merged: 0, skippedConflict: 0, skippedAmbiguous: 0, skippedBo: 0 };
const remaining: ReconcileEntry[] = attachOrphans(rows, entries, byKey, stats);
const merged: ReconcileRow[] = mergeClustersByName(rows, byKey, stats);
const result: ReconcileResult = reconcileClustersByName(rows, entries);
const fromFullEntries = (input: readonly PlatformEntry[]): ReconcileResult => reconcileClustersByName(rows, input);
reconcileClustersByName(null, undefined);
const ambiguity: number = AMBIGUOUS_ATTACH_GAP_MS;
// @ts-expect-error Statistics are numeric accumulators.
stats.attached = "1";
// @ts-expect-error Direct attachment needs a source platform and source ID.
attachOrphans(rows, [{ rowKey: "IA:i" }], byKey, stats);
// @ts-expect-error Match links are keyed by platform, not a textual shorthand.
mergeClustersByName([{ Matchs: "OB:o" }], byKey, stats);
// @ts-expect-error Reconciliation is synchronous.
const scheduled: Promise<ReconcileResult> = result;
void [remaining, merged, fromFullEntries, ambiguity, scheduled];
