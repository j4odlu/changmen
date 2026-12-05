import type { PermissionProfile } from "../auth/admin_auth.js";

export interface AdminLeaderboardUser {
  userId: string;
  userName: string;
  isAdmin: boolean;
  excluded: boolean;
}

export interface LeaderboardExcludeInput {
  userId?: unknown;
  excluded?: unknown;
}

export declare function getAdminLeaderboardUsers(caller: PermissionProfile | null | undefined): Promise<AdminLeaderboardUser[]>;
export declare function setAdminLeaderboardExcluded(body: LeaderboardExcludeInput, caller: PermissionProfile | null | undefined): Promise<AdminLeaderboardUser>;
