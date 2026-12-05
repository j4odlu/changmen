import type { OptionalIdentityId } from "@changmen/match-identity/types";
import type { PlatformEntry } from "../compose/normalize/types.ts";

export type ReconcileEntry = Pick<PlatformEntry,
  "platform" | "sourceMatchId" | "homeN" | "awayN" | "homeName" | "awayName" |
  "homeGb" | "awayGb" | "startMs" | "gameCode" | "Game" | "GameID" | "BO" | "rowKey"
> & { gameId?: OptionalIdentityId };

export interface ReconcilePbMeta {
  _pbSiblingSourceMatchIds?: readonly unknown[] | null;
  _pbRotNum?: unknown;
}

export interface ReconcileRow extends ReconcilePbMeta {
  Matchs?: Record<string, OptionalIdentityId> | null;
  Title?: unknown;
  StartTime?: number | null;
  Game?: string | null;
  GameID?: OptionalIdentityId;
  gameId?: OptionalIdentityId;
  gameCode?: string | null;
  BO?: number | null;
  MergeKey?: string | null;
  _clusterBasis?: string | null;
  _reconciled?: boolean;
  _entryCount?: number;
  readonly [key: string]: unknown;
}

export interface ReconcileStats {
  attached: number;
  merged: number;
  skippedConflict: number;
  skippedAmbiguous: number;
  skippedBo: number;
}

export interface ReconcileGbPair { homeGb: string; awayGb: string }
export interface ReconcilePairMeta {
  namePairs: ReadonlySet<string>;
  gbPair: ReconcileGbPair | null;
  bo: number;
  gameKey: string;
  startMs: number;
}
export interface ReconcileClusterMeta extends ReconcilePairMeta {
  members: ReconcileEntry[];
  isSeed: boolean;
}
export interface ReconcileResult { list: ReconcileRow[]; stats: ReconcileStats }
