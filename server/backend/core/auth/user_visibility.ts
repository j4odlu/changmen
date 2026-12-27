import * as sb from "@changmen/db";
import { getTeamId, isAdminUser, isLeaderUser } from "./admin_auth.js";
import type { ScopeProfile, VisibleUserIds, MonthReportQuery, AdminMonthReportScope } from "./role_filter.js";

/** 管理端报表/筛选：无 team_id 的用户 */
export const UNGROUPED_TEAM_ID = "__none__";

function profileTeamId(profile: ScopeProfile | null | undefined): string {
  const raw = profile?.team_id ?? profile?.teamId;
  return raw != null && String(raw).trim() ? String(raw).trim() : "";
}

function resolveVisibleUserIds(caller: ScopeProfile | null | undefined, allProfiles: readonly ScopeProfile[] | null | undefined): Set<string> | null {
  if (!caller || isAdminUser(caller))
    return null;
  const teamId = getTeamId(caller);
  if (isLeaderUser(caller) && teamId) {
    const tid = String(teamId);
    return new Set(
      (allProfiles || []).filter(p => profileTeamId(p) === tid).map(p => String(p.id)),
    );
  }
  return new Set([String(caller.id)]);
}

// Extra grants apply only to reporting. Account management and realtime retain their own scope.
export function resolveReadUserIds(caller: ScopeProfile | null | undefined, profiles: readonly ScopeProfile[] | null | undefined): Set<string> | null {
  const base = resolveVisibleUserIds(caller, profiles);
  if (!base || !caller?.readTeamIds?.length)
    return base;
  const allowed = new Set(caller.readTeamIds);
  const ids = isLeaderUser(caller) ? base : new Set<string>();
  for (const profile of profiles || []) {
    if (allowed.has(profileTeamId(profile)))
      ids.add(String(profile.id));
  }
  return ids;
}

/** 团队长权限下可见的 userId 列表（admin 返回 null = 全部可见） */
export async function getVisibleUserIds(caller: ScopeProfile | null | undefined): Promise<Set<string> | null> {
  if (!caller || isAdminUser(caller))
    return null;
  const allProfiles = await sb.fetchProfilesAdmin();
  return resolveVisibleUserIds(caller, allProfiles);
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
export function filterUserIdsByTeam(allProfiles: readonly ScopeProfile[] | null | undefined, teamId: unknown, visibleIds?: VisibleUserIds): string[] {
  const tid = String(teamId || "").trim();
  let ids = (allProfiles || [])
    .filter((p) => {
      const pTeam = profileTeamId(p);
      if (!tid)
        return true;
      if (tid === UNGROUPED_TEAM_ID)
        return !pTeam;
      return pTeam === tid;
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
export function resolveAdminMonthReportScope(caller: ScopeProfile | null | undefined, query: MonthReportQuery | null | undefined, allProfiles: readonly ScopeProfile[] | null | undefined): AdminMonthReportScope {
  const visibleIds = resolveReadUserIds(caller, allProfiles);
  const uid = query?.userId != null && String(query.userId).trim()
    ? String(query.userId).trim()
    : "";
  const tid = query?.teamId != null && String(query.teamId).trim()
    ? String(query.teamId).trim()
    : "";

  if (visibleIds && uid && !visibleIds.has(uid))
    return { error: "无权查看该用户的报表" };

  if (visibleIds && tid) {
    const callerTeam = String(getTeamId(caller) || "");
    if (tid === UNGROUPED_TEAM_ID || ((!isLeaderUser(caller) || tid !== callerTeam) && !caller?.readTeamIds?.includes(tid)))
      return { error: "无权查看该团队的报表" };
  }

  if (tid) {
    const members = filterUserIdsByTeam(allProfiles, tid, visibleIds);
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
  const allProfiles = await sb.fetchProfilesAdmin();
  return resolveAdminMonthReportScope(caller, query, allProfiles);
}

export { resolveVisibleUserIds };
