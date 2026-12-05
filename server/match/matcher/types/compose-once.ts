import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";
import type { EndedMatchRow } from "../compose/shape/ended_filter.ts";
import type { ProjectionStats } from "../compose/sides/project_sources.ts";
import type { BackfillSummary } from "../ops/backfill_platform_match_ids.ts";
import type { PipelineSnapshot } from "./pipeline.ts";
import type { RefreshMatchRow, RefreshStoredRow } from "./refresh-matches.ts";
import type { ComposerSnapshot } from "./composer-snapshot.ts";
import type { ComposerExistingWriteRow } from "./composer-write.ts";

export interface ComposeOnceOptions {
  write?: boolean;
  registerTeams?: boolean;
  forceReanchorOrientation?: boolean;
  stickyOrientation?: boolean;
  viaMatcherWriter?: boolean;
  allowEmptyWrite?: boolean;
  fromVenuesOnly?: boolean;
}
export interface ComposeEndPatchRow extends EndedMatchRow {
  readonly start_time?: unknown;
  readonly StartTime?: unknown;
}
export interface ComposeEndPatchInput {
  previousActiveIds?: readonly unknown[] | null;
  info?: readonly { readonly ID?: unknown }[] | null;
  endedRows?: readonly { readonly ID?: unknown }[] | null;
  clientRows?: readonly (ComposeEndPatchRow | null | undefined)[] | null;
  platformMatches?: PlatformMatchBuckets | null;
  now?: number;
}
export interface ComposeEndPatch { markEndedIds: number[]; activeGaps: number[] }
export interface EmptyWriteInput {
  info?: readonly unknown[] | null;
  endedCount?: unknown;
  allowEmptyWrite?: boolean;
  processedActiveIds?: ReadonlySet<number> | Iterable<number> | null;
  previousActiveIds?: Iterable<number> | null;
  markEndedIds?: readonly unknown[] | null;
  endedRowIds?: Iterable<unknown>;
}
export type EmptyWriteDecision = {
  ok: true;
  reason: "nonempty" | "forced" | "all_ended_no_previous" | "lifecycle_only" | "all_sources_gone_covered" | "all_ended_covered";
} | {
  ok: false;
  reason: "empty_without_ended" | "empty_but_unprocessed_actives";
  uncoveredCount?: number;
};
export interface ComposeAlignStats {
  alignedById?: number;
  alignedByName?: number;
  skipped?: boolean;
  reason?: string;
}
export type ComposeProjectStats = ProjectionStats;
/** Existing snapshot fields are viewed through the downstream pipeline boundaries, without runtime conversion. */
export interface ComposeRunSnapshot extends PipelineSnapshot {
  readonly clientRows?: readonly (RefreshStoredRow & ComposerExistingWriteRow)[] | null;
  teamReg?: ComposerSnapshot["teamReg"];
  nameSync?: ComposerSnapshot["nameSync"];
}
export interface ComposeOnceResult {
  matchCount: number;
  builtAt: number;
  wrote: boolean;
  projectStats: ComposeProjectStats;
  alignStats: ComposeAlignStats;
  skippedBindings: number;
  endedCount: number;
  markEndedIds: number[];
  activeGaps: number[];
  mergedDuplicateIds: number;
  matchIdBackfill: BackfillSummary | null;
  teamReg: ComposeRunSnapshot["teamReg"];
  nameSync: ComposeRunSnapshot["nameSync"];
  previousActiveIds: number[];
  fromVenuesOnly: boolean;
  matches: ComposeRunSnapshot["matches"];
  info: readonly RefreshMatchRow[];
  timing: { clusterMs: number; matchMs: number; endMs: number };
}
