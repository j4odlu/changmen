import type { PermissionProfile } from "./admin_auth.js";

export type ScopeProfile = PermissionProfile;
export type VisibleUserIds = ReadonlySet<string> | null | undefined;
export interface MonthReportQuery {
  userId?: unknown;
  teamId?: unknown;
}
/** An empty userIds array remains a restricted, empty result; {} is unrestricted. */
export type AdminMonthReportScope = {
  error: string; userId?: never; userIds?: never;
} | {
  error?: never; userId: string; userIds?: never;
} | {
  error?: never; userId?: never; userIds: string[];
} | {
  error?: never; userId?: never; userIds?: never;
};

export const UNGROUPED_TEAM_ID: "__none__";
export interface TeamScopeRow { id?: unknown; parent_team_id?: unknown; parentTeamId?: unknown }
export function resolveVisibleTeamIds(caller: ScopeProfile | null | undefined, allTeams: readonly TeamScopeRow[] | null | undefined): Set<string> | null;
export function resolveVisibleUserIds(caller: ScopeProfile | null | undefined, allProfiles: readonly ScopeProfile[] | null | undefined, allTeams?: readonly TeamScopeRow[] | null): Set<string> | null;
export function getVisibleUserIds(caller: ScopeProfile | null | undefined): Promise<Set<string> | null>;
export function filterProfiles<T extends ScopeProfile>(profiles: T[], visibleIds?: VisibleUserIds): T[];
export function filterProfiles<T extends ScopeProfile>(profiles: readonly T[] | null | undefined, visibleIds: ReadonlySet<string>): T[];
export function filterProfiles<T extends ScopeProfile>(profiles: readonly T[] | null | undefined, visibleIds?: VisibleUserIds): readonly T[] | null | undefined;
export function filterUserIdsByTeam(allProfiles: readonly ScopeProfile[] | null | undefined, teamId: unknown, visibleIds?: VisibleUserIds, allTeams?: readonly TeamScopeRow[] | null): string[];
export function resolveAdminMonthReportScope(caller: ScopeProfile | null | undefined, query: MonthReportQuery | null | undefined, allProfiles: readonly ScopeProfile[] | null | undefined, allTeams?: readonly TeamScopeRow[] | null): AdminMonthReportScope;
export function getAdminMonthReportScope(caller: ScopeProfile | null | undefined, query: MonthReportQuery | null | undefined): Promise<AdminMonthReportScope>;
