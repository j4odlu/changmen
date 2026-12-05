import type { ClientMatchIndexRow, OptionalIdentityId } from "@changmen/match-identity/types";
import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";

/** Buckets are read; matched platform rows retain their existing in-place ID writes. */
export type AlignmentMatches = PlatformMatchBuckets;

export interface AlignmentClientRow extends ClientMatchIndexRow {
  readonly title?: unknown;
  readonly Title?: unknown;
  readonly game_id?: OptionalIdentityId;
  readonly GameID?: OptionalIdentityId;
  readonly start_time?: unknown;
  readonly StartTime?: unknown;
}

export interface AlignmentIndexes {
  byIdKey: Map<string, AlignmentClientRow[]>;
  byNameKey: Map<string, AlignmentClientRow[]>;
}

export interface AlignmentStats {
  alignedById: number;
  alignedByName: number;
}
