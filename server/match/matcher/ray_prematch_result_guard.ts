import { readJsonFile, writeJsonFile } from "@changmen/storage/json_file_store";

import type { RayGuardFilterOptions, RayGuardMatchRow, RayNativeOdd, RayNativePayload } from "./types/ray-prematch-result-guard.ts";

const FILE = "ray_match_risks";
let closed: Set<unknown> | undefined;

/** 运维页每次读持久记录，兼容独立 matcher UI 与采集宿主处于不同进程。只读，不改变关闭状态。 */
export function readRayRiskIds(): string[] {
  const saved = readJsonFile<unknown>(FILE, []);
  return Array.isArray(saved)
    ? [...new Set(saved.filter(key => typeof key === "string" && /^RAY:\d+$/.test(key)).map(key => key.slice(4)))]
    : [];
}

function closedKeys(): Set<unknown> {
  if (!closed) {
    const saved = readJsonFile<unknown>(FILE, []);
    closed = new Set(Array.isArray(saved) ? saved.filter(key => typeof key === "string") : []);
  }
  return closed;
}

function remember(keys: Iterable<unknown>): void {
  const current = closedKeys();
  const next = new Set([...current, ...keys]);
  if (next.size === current.size) return;
  // 先持久化再发布内存状态；失败可由下一轮原有采集重试。
  writeJsonFile(FILE, [...next]);
  closed = next;
}

function startTime(value: unknown): number {
  let raw = String(value ?? "").trim().replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(raw)) raw += "+08:00";
  return Date.parse(raw);
}

/** [changmen 扩展] 只读 RAY 原始赛果，不依赖下注盘口白名单或 PM 比分推断。 */
export function hasRayPrematchAnomaly(matchId: unknown, payload: unknown, now = Date.now()): boolean {
  if (!/^\d+$/.test(String(matchId)) || !payload || typeof payload !== "object"
    || String((payload as RayNativePayload).id ?? "") !== String(matchId)) return false;
  const boMatch = /^(?:bo)?(3|5|7)$/i.exec(String((payload as RayNativePayload).round ?? "").trim());
  if (!boMatch || Number((payload as RayNativePayload).status) !== 1 || !(startTime((payload as RayNativePayload).start_time) > now)) return false;
  const bo = Number(boMatch[1]);
  const teams = (payload as RayNativePayload).team;
  if (!Array.isArray(teams) || teams.length !== 2 || teams.some(team => !team)
    || !Array.isArray((payload as RayNativePayload).odds)) return false;
  const teamIds = new Set(teams.map(team => String(team!.team_id ?? "")));
  if (teamIds.size !== 2 || teamIds.has("") || !teams.some(team => Number(team!.pos) === 1)
    || !teams.some(team => Number(team!.pos) === 2)) return false;
  for (let map = 1; map <= bo; map++) {
    const rows = (payload as RayNativePayload).odds!.filter(row => row && row.group_name === "获胜者"
      && new RegExp(`^(?:map|r)?${map}$`, "i").test(String(row.match_stage))) as RayNativeOdd[];
    if (rows.length !== 2 || !rows[0].odds_group_id
      || String(rows[0].odds_group_id) !== String(rows[1].odds_group_id)
      || rows.some(row => !teamIds.has(String(row.team_id)))
      || String(rows[0].team_id) === String(rows[1].team_id)
      || !rows[0].odds_id || !rows[1].odds_id
      || String(rows[0].odds_id) === String(rows[1].odds_id)) return false;
    if (map < bo) {
      if (rows.some(row => !(row.win === -1 || row.win === "-1") || ![1, 2, 3].includes(Number(row.status)))) return false;
    }
    else if (rows.some(row => Number(row.status) !== 5)
      || !rows.some(row => row.win === 1 || row.win === "1")
      || !rows.some(row => row.win === 0 || row.win === "0")) return false;
  }
  return true;
}

export function observeRayMatchResult(matchId: unknown, payload: unknown, now = Date.now()): void {
  if (hasRayPrematchAnomaly(matchId, payload, now)) remember([`RAY:${matchId}`]);
}

/** 整场过滤，保留合场记录和历史订单；关联来源变化不自动解除已经命中的异常。 */
export function filterRayRiskMatches<T extends RayGuardMatchRow>(matches: readonly T[], { persist = true }: RayGuardFilterOptions = {}): T[] {
  const keysFor: (row: T) => string[] = row => [
    ...(Number.isSafeInteger(Number(row.ID ?? row.id)) && Number(row.ID ?? row.id) > 0 ? [`match:${row.ID ?? row.id}`] : []),
    ...Object.entries(row.Matchs ?? row.matchs ?? {}).filter(([, id]) => id != null && String(id) !== "")
      .map(([provider, id]) => `${provider}:${id}`),
  ];
  // 同一批列表中相互关联的行也必须一起排除，不依赖返回顺序。
  const saved = readJsonFile<unknown>(FILE, []);
  const blocked = new Set([...closedKeys(), ...(Array.isArray(saved) ? saved : [])]);
  let previousSize: number;
  do {
    previousSize = blocked.size;
    for (const row of matches) {
      const keys = keysFor(row);
      if (keys.some(key => blocked.has(key))) for (const key of keys) blocked.add(key);
    }
  } while (blocked.size !== previousSize);
  if (persist) remember(blocked);
  return matches.filter(row => !keysFor(row).some(key => blocked.has(key)));
}
