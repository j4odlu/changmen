import { isAdminUser } from "../auth/admin_auth.js";

import type { LeaderboardProfile } from "./leaderboard_policy.js";

/** [changmen 扩展] 显式配置优先；未配置时管理员默认排除，其他用户默认参与。 */
export function isExcludedFromLeaderboard(profile: LeaderboardProfile): boolean {
  return typeof profile.leaderboard_excluded === "boolean"
    ? profile.leaderboard_excluded
    : isAdminUser(profile);
}
