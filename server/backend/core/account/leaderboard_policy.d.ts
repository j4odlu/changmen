import type { PermissionProfile } from "../auth/admin_auth.js";

export interface LeaderboardProfile extends PermissionProfile {
  user_name?: unknown;
  leaderboard_excluded?: unknown;
}

export declare function isExcludedFromLeaderboard(profile: LeaderboardProfile): boolean;
