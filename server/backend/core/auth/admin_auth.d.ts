/** Only fields read by the permission helpers; legacy values are compared without coercion. */
export interface PermissionProfile {
  id?: unknown;
  role?: unknown;
  isAdmin?: unknown;
  is_admin?: unknown;
  teamId?: unknown;
  team_id?: unknown;
  readTeamIds?: readonly string[];
}

export interface AdminPermissionError extends Error {
  code: "FORBIDDEN";
}

export function isAdminUser(profile: PermissionProfile | null | undefined): boolean;
export function isLeaderUser(profile: PermissionProfile | null | undefined): boolean;
export function canAccessAdminPanel(profile: PermissionProfile | null | undefined): boolean;
export function getTeamId(profile: PermissionProfile | null | undefined): unknown;
export function assertAdmin(profile: PermissionProfile | null | undefined): void;
export function assertLeaderOrAdmin(profile: PermissionProfile | null | undefined): void;
