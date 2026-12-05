import type { BuiltClientMatch, ClientMatchIdentityAdapter, MatchBetRow, OptionalIdentityId } from "@changmen/match-identity/types";
import type { ClientMatchWriteInput } from "../compose/write_payload.ts";
import type { EndedMatchRow } from "../compose/shape/ended_filter.ts";
import type { ProjectionContext, ProjectionSource, ProjectionStats } from "../compose/sides/project_sources.ts";
import type { StructureTimers } from "../compose/structure/resolve_structure.ts";
import type { PlatformBetBuckets, PlatformMatchBuckets } from "../compose/normalize/types.ts";
import type { AlignmentStats } from "./alignment.ts";
import type { ClusterBindings, ClusterRow } from "./clusters.ts";
import type { RefreshPassOptions, RefreshStoredRow } from "./refresh-matches.ts";

/** Raw incoming rows keep the existing conversions in the identity/structure/projection leaves. */
export interface PipelineInputRow extends ClientMatchWriteInput {
  readonly [key: string]: unknown;
}
export interface PipelineBetSource extends ProjectionSource {
  readonly [key: string]: unknown;
}
export interface PipelineBet extends MatchBetRow {
  Sources?: Record<string, PipelineBetSource | null | undefined> | null;
  InitialHomeOdds?: unknown;
  InitialAwayOdds?: unknown;
  Name?: unknown;
  HomeName?: unknown;
  AwayName?: unknown;
  readonly [key: string]: unknown;
}
/** Existing leaf output shape; mutation is in place throughout Match. */
export interface PipelineMatchRow extends BuiltClientMatch {
  Matchs: Record<string, OptionalIdentityId>;
  Bets: PipelineBet[];
  Reverse?: unknown[] | null;
  HomeGbTeamId?: OptionalIdentityId;
  AwayGbTeamId?: OptionalIdentityId;
  readonly [key: string]: unknown;
}
export interface PipelineSnapshot {
  readonly matches?: PlatformMatchBuckets | null;
  readonly bets?: PlatformBetBuckets | null;
  readonly timers?: StructureTimers | null;
  readonly clientRows?: readonly RefreshStoredRow[] | null;
  readonly alignClientRows?: readonly RefreshStoredRow[] | null;
  readonly platformBindingsByClientId?: ClusterBindings | null;
  readonly platformOverrides?: ProjectionContext["platformOverrides"] | null;
  readonly _fromVenuesOnly?: boolean;
  readonly [key: string]: unknown;
}
export interface PipelineOptions extends RefreshPassOptions {
  readonly adapter?: ClientMatchIdentityAdapter | null;
  readonly existingIdKeyIndex?: ReadonlyMap<string, number> | null;
  readonly allowInsert?: boolean;
}
export interface ComposeFromSnapshotResult {
  list: ClusterRow[];
  alignStats: AlignmentStats | { skipped: true; reason: "fromVenuesOnly" };
  skippedBindings: number;
  fromVenuesOnly: boolean;
}
export interface MatchPassResult {
  info: PipelineMatchRow[];
  projectStats: ProjectionStats;
  mergedDuplicateIds: number;
  preEndedCount: number;
  processedActiveIds: Set<number>;
  existingIdKeyIndex: Map<string, number>;
  fromVenuesOnly: boolean;
}
export interface EndPassResult<T extends EndedMatchRow> {
  info: T[];
  endedRows: T[];
  endedCount: number;
}
export interface ResolveAndProjectResult extends Omit<MatchPassResult, "info" | "existingIdKeyIndex"> {
  info: readonly PipelineMatchRow[];
  endedRows: PipelineMatchRow[];
  endedCount: number;
}
