import type { OptionalIdentityId, PlatformMatchIds } from "@changmen/match-identity/types";
import type { LiveShapeBet, LiveShapeRow } from "../compose/shape/live_shape.ts";
import type { LifecycleClientRow } from "../lib/match_lifecycle.ts";
import type { PlatformMatchBuckets } from "../compose/normalize/types.ts";

export type RefreshBetSource = Readonly<Record<string, unknown>>;

export interface RefreshBet extends LiveShapeBet {
  Sources?: Record<string, RefreshBetSource | null | undefined> | null;
  readonly [key: string]: unknown;
}

export interface RefreshMatchRow extends LiveShapeRow {
  MergeKey?: unknown;
  Game?: unknown;
  GameID?: unknown;
  StartTime?: unknown;
  BO?: unknown;
  RoundStart?: unknown;
  Matchs: Record<string, OptionalIdentityId>;
  Bets: RefreshBet[];
  Reverse?: unknown[] | null;
  HomeGbTeamId?: unknown;
  AwayGbTeamId?: unknown;
  readonly [key: string]: unknown;
}

export interface RefreshStoredRow extends LifecycleClientRow {
  readonly merge_key?: unknown;
  readonly title?: unknown;
  readonly game?: unknown;
  readonly game_id?: unknown;
  readonly start_time?: unknown;
  readonly bo?: unknown;
  readonly round?: unknown;
  readonly round_start?: unknown;
  readonly matchs?: PlatformMatchIds | null;
  readonly bets?: readonly RefreshBet[] | null;
  readonly reverse?: readonly unknown[] | null;
  readonly home_gb_team_id?: unknown;
  readonly away_gb_team_id?: unknown;
}

export interface RefreshSnapshot {
  readonly matches?: PlatformMatchBuckets | null;
  readonly clientRows?: readonly RefreshStoredRow[] | null;
  readonly [key: string]: unknown;
}

export interface RefreshPassOptions {
  readonly forceReanchorOrientation?: boolean;
  readonly stickyOrientation?: boolean;
  readonly fromVenuesOnly?: boolean;
  readonly allowExistingSingle?: boolean;
  readonly [key: string]: unknown;
}

export interface RefreshOptions extends RefreshPassOptions {
  readonly endedIds?: readonly unknown[];
}
