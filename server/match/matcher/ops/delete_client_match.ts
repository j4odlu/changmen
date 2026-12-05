/// <reference path="../types/db-client-lifecycle.d.ts" />
import * as db from "@changmen/db";
import { removeClientMatchFromMemory } from "../runtime_ports.ts";
import { invalidateMatcherRdsSnapshot } from "./rds_snapshot_cache.ts";
import { matchMergeOnce } from "./match_merge_once.ts";
import { withMatcherWriteLock } from "../lib/write_guard.ts";
import "../lib/env.ts";

/**
 * 强制结束：写 ended_at，保留 matchs 与 platform_matches；不搬 history。
 * 场馆继续上报时仍归属原比赛，不重新参与合场；Client_GetMatchs 不再返回。
 */

import type { MatchMergeResult } from "./match_merge_once.ts";

export interface ForceEndClientMatchResult {
  ok: true;
  id: number;
  title: string;
  ended: true;
  archived: true;
  alreadyEnded: boolean;
  ended_at: unknown;
  platformMatchesDeleted: 0;
  deletedPlatforms: string[];
  matchMerge: MatchMergeResult;
}

async function forceEndClientMatch(clientMatchId: unknown): Promise<ForceEndClientMatchResult> {
  const cmId = Number(clientMatchId);
  if (!Number.isFinite(cmId))
    throw new Error("无效的赛事 ID");

  const { cm, result } = await withMatcherWriteLock(async () => {
    const cm = await db.fetchClientMatchRow(cmId, "id, title, matchs, ended_at");
    if (!cm) throw new Error("赛事不存在");
    const result = await db.forceEndClientMatch(cmId);
    removeClientMatchFromMemory(cmId);
    invalidateMatcherRdsSnapshot(["platformMatches", "clientMatches"]);
    return { cm, result };
  });
  const matchMerge = await matchMergeOnce({ afterInFlight: true });

  return {
    ok: true,
    id: cmId,
    title: cm.title || "",
    ended: true,
    archived: true,
    alreadyEnded: !!result.alreadyEnded,
    ended_at: result.ended_at,
    platformMatchesDeleted: 0,
    deletedPlatforms: [],
    matchMerge,
  };
}

/** @deprecated 别名：旧 API / UI 仍叫 archive */
async function clientMatchToHistory(clientMatchId: unknown): Promise<ForceEndClientMatchResult> {
  return forceEndClientMatch(clientMatchId);
}

export { clientMatchToHistory, forceEndClientMatch };
