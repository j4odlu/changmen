import type { OptionalIdentityId } from "@changmen/match-identity/types";
import type { PbClientMatchRow } from "../compose/normalize/pb_rotnum_collapse.ts";
import type { PlatformBetBuckets } from "../compose/normalize/types.ts";
import type { ReconcileRow } from "./reconcile.ts";

export interface ClusterRow extends ReconcileRow {
  ID?: unknown;
  Matchs: Record<string, OptionalIdentityId>;
  Round?: unknown;
  RoundStart?: unknown;
  Reverse?: unknown[];
  Bets?: unknown[];
  _seedHomeGb?: string;
  _seedAwayGb?: string;
}

export interface ClusterExistingClientRow extends PbClientMatchRow {
  readonly id?: unknown;
  readonly merge_key?: unknown;
  readonly home_gb_team_id?: unknown;
  readonly away_gb_team_id?: unknown;
}

export interface ClusterBinding {
  readonly platform?: string | null;
  readonly Platform?: string | null;
  readonly source_match_id?: unknown;
  readonly SourceMatchID?: unknown;
  readonly sourceMatchId?: unknown;
}

export type ClusterBindings = ReadonlyMap<unknown, readonly ClusterBinding[] | null | undefined>;

export interface ClusterOptions {
  readonly bets?: PlatformBetBuckets;
  readonly pbRotnumCollapse?: boolean | null;
}

export interface ClusterBindingResult {
  list: ClusterRow[];
  skippedBindings: number;
}
