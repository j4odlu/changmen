/**
 * client_matches 写库字段辅助。
 * home/away gb：_clearGbLock → 0（清空）；否则 undefined/null → null（保留旧锁）。
 */
import type { PlatformMatchIds } from "@changmen/match-identity/types";

/** Raw IDs and clear flags retain their existing nullish/truthy behavior. */
export interface GbLockWriteInput {
  _clearGbLock?: unknown;
  HomeGbTeamId?: unknown;
  AwayGbTeamId?: unknown;
}
export interface ClientMatchWriteInput extends GbLockWriteInput {
  ID?: unknown;
  MergeKey?: unknown;
  Title?: unknown;
  Game?: unknown;
  GameID?: unknown;
  StartTime?: unknown;
  BO?: unknown;
  Round?: unknown;
  RoundStart?: unknown;
  Reverse?: unknown;
  Matchs?: PlatformMatchIds | null;
  Bets?: readonly unknown[] | null;
}
export interface ClientMatchWriteOptions { endedAt?: unknown }
/** Collection members are passed through without inspecting or copying them. */
export interface ClientMatchWritePayload<TBuiltAt = unknown> {
  id: number;
  merge_key: string | null;
  title: string;
  game: string;
  game_id: string;
  start_time: number;
  bo: number;
  round: number;
  round_start: number;
  reverse: readonly unknown[];
  matchs: PlatformMatchIds;
  bets: readonly unknown[];
  home_gb_team_id: unknown;
  away_gb_team_id: unknown;
  built_at: TBuiltAt;
  ended_at: number | TBuiltAt | null;
}

export function gbTeamIdForWrite(row: GbLockWriteInput | null | undefined, side: "home" | "away"): unknown {
  if (row?._clearGbLock)
    return 0;
  const v = side === "away" ? row?.AwayGbTeamId : row?.HomeGbTeamId;
  return v ?? null;
}

export function clientMatchWriteRow<TBuiltAt>(m: ClientMatchWriteInput, builtAt: TBuiltAt, { endedAt = null }: ClientMatchWriteOptions = {}): ClientMatchWritePayload<TBuiltAt> {
  return {
    id: Number(m.ID),
    merge_key: m.MergeKey ? String(m.MergeKey) : null,
    title: String(m.Title || ""),
    game: String(m.Game || ""),
    game_id: String(m.GameID || ""),
    start_time: Number(m.StartTime) || 0,
    bo: Number(m.BO) || 0,
    round: Number(m.Round) || 0,
    round_start: Number(m.RoundStart) || 0,
    reverse: Array.isArray(m.Reverse) ? m.Reverse : [],
    matchs: m.Matchs || {},
    bets: m.Bets || [],
    home_gb_team_id: gbTeamIdForWrite(m, "home"),
    away_gb_team_id: gbTeamIdForWrite(m, "away"),
    built_at: builtAt,
    ended_at: endedAt == null || endedAt === "" ? null : Number(endedAt) || builtAt,
  };
}
