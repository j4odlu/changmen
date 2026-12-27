import * as sb from "@changmen/db";
import { getTeamId, isAdminUser, isLeaderUser } from "./admin_auth.js";
import { collectTeamSubtreeIds } from "./team_hierarchy.js";
import type { TeamHierarchyRow } from "./team_hierarchy.js";
import type { ScopeProfile, VisibleUserIds, MonthReportQuery, AdminMonthReportScope } from "./role_filter.js";

/** 管理端报表/筛选：无 team_id 的用户 */
export const UNGROUPED_TEAM_ID = "__none__";

function profileTeamId(profile: ScopeProfile | null | undefined): string {
  const raw = profile?.team_id ?? profile?.teamId;
  return raw != null && String(raw).trim() ? String(raw).trim() : "";
}

function resolveVisibleTeamIds(
  caller: ScopeProfile | null | undefined,
  allTeams: readonly TeamHierarchyRow[] | null | undefined,
): Set<string> | null {
  if (!caller || isAdminUser(caller))
    return null;
  const teamId = getTeamId(caller);
  if (isLeaderUser(caller) && teamId)
    return collectTeamSubtreeIds(allTeams, [String(teamId)]);
  return new Set<string>();
}

function resolveVisibleUserIds(
  caller: ScopeProfile | null | undefined,
  allProfiles: readonly ScopeProfile[] | null | undefined,
  allTeams: readonly TeamHierarchyRow[] | null | undefined = [],
): Set<string> | null {
  if (!caller || isAdminUser(caller))
    return null;
  const teamId = getTeamId(caller);
  if (isLeaderUser(caller) && teamId) {
    const visibleTeams = collectTeamSubtreeIds(allTeams, [String(teamId)]);
    return new Set(
      (allProfiles || []).filter(p => visibleTeams.has(profileTeamId(p))).map(p => String(p.id)),
    );
  }
  return new Set([String(caller.id)]);
}

/** 团队长权限下可见的 userId 列表（admin 返回 null = 全部可见） */
export async function getVisibleUserIds(caller: ScopeProfile | null | undefined): Promise<Set<string> | null> {
  if (!caller || isAdminUser(caller))
    return null;
  if (!isLeaderUser(caller) || !getTeamId(caller)) {
    const allProfiles = await sb.fetchProfilesAdmin();
    return resolveVisibleUserIds(caller, allProfiles);
  }
  const [allProfiles, allTeams] = await Promise.all([
    sb.fetchProfilesAdmin(),
    sb.fetchTeams(),
  ]);
  return resolveVisibleUserIds(caller, allProfiles, allTeams as TeamHierarchyRow[]);
}

export function filterProfiles<T extends ScopeProfile>(profiles: T[], visibleIds?: VisibleUserIds): T[];
export function filterProfiles<T extends ScopeProfile>(profiles: readonly T[] | null | undefined, visibleIds: ReadonlySet<string>): T[];
export function filterProfiles<T extends ScopeProfile>(profiles: readonly T[] | null | undefined, visibleIds?: VisibleUserIds): readonly T[] | null | undefined;
export function filterProfiles<T extends ScopeProfile>(profiles: readonly T[] | null | undefined, visibleIds?: VisibleUserIds): readonly T[] | null | undefined {
  if (!visibleIds)
    return profiles;
  return (profiles || []).filter(p => visibleIds.has(String(p.id)));
}

/** 按团队筛 userId；teamId 为空则只套 visibleIds（admin 且无团队 = 全部） */
export function filterUserIdsByTeam(
  allProfiles: readonly ScopeProfile[] | null | undefined,
  teamId: unknown,
  visibleIds?: VisibleUserIds,
  allTeams: readonly TeamHierarchyRow[] | null | undefined = [],
): string[] {
  const tid = String(teamId || "").trim();
  const teamScope = tid && tid !== UNGROUPED_TEAM_ID
    ? collectTeamSubtreeIds(allTeams, [tid])
    : null;
  let ids = (allProfiles || [])
    .filter((p) => {
      const pTeam = profileTeamId(p);
      if (!tid)
        return true;
      if (tid === UNGROUPED_TEAM_ID)
        return !pTeam;
      return Boolean(teamScope?.has(pTeam));
    })
    .map(p => String(p.id));
  if (visibleIds)
    ids = ids.filter(id => visibleIds.has(id));
  return ids;
}

/**
 * 管理端月报范围：单用户优先；否则按团队（或团队长可见集）。
 * userIds: [] 表示团队无成员（不是全站）。
 */
export function resolveAdminMonthReportScope(
  caller: ScopeProfile | null | undefined,
  query: MonthReportQuery | null | undefined,
  allProfiles: readonly ScopeProfile[] | null | undefined,
  allTeams: readonly TeamHierarchyRow[] | null | undefined = [],
): AdminMonthReportScope {
  const visibleIds = resolveVisibleUserIds(caller, allProfiles, allTeams);
  const visibleTeams = resolveVisibleTeamIds(caller, allTeams);
  const uid = query?.userId != null && String(query.userId).trim()
    ? String(query.userId).trim()
    : "";
  const tid = query?.teamId != null && String(query.teamId).trim()
    ? String(query.teamId).trim()
    : "";

  if (visibleIds && uid && !visibleIds.has(uid))
    return { error: "无权查看该用户的报表" };

  if (visibleIds && tid) {
    if (tid === UNGROUPED_TEAM_ID || !visibleTeams?.has(tid))
      return { error: "无权查看该团队的报表" };
  }

  if (tid) {
    const members = filterUserIdsByTeam(allProfiles, tid, visibleIds, allTeams);
    if (uid && !members.includes(uid))
      return { error: "该用户不属于所选团队" };
    if (uid)
      return { userId: uid };
    return { userIds: members };
  }

  if (uid)
    return { userId: uid };
  if (visibleIds)
    return { userIds: [...visibleIds] };
  return {};
}

export async function getAdminMonthReportScope(caller: ScopeProfile | null | undefined, query: MonthReportQuery | null | undefined): Promise<AdminMonthReportScope> {
  const tid = query?.teamId != null && String(query.teamId).trim()
    ? String(query.teamId).trim()
    : "";
  const needsTeams = Boolean(tid) || Boolean(caller && isLeaderUser(caller) && getTeamId(caller));
  const [allProfiles, allTeams] = await Promise.all([
    sb.fetchProfilesAdmin(),
    needsTeams ? sb.fetchTeams() : Promise.resolve([]),
  ]);
  return resolveAdminMonthReportScope(caller, query, allProfiles, allTeams as TeamHierarchyRow[]);
}

export { resolveVisibleTeamIds, resolveVisibleUserIds };
