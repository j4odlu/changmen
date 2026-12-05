import type * as policyEntry from "./leaderboard_policy.js";
import * as policy from "./leaderboard_exclusion_policy.ts";
import type * as adminEntry from "./admin_leaderboard.js";
import * as admin from "./leaderboard_admin_service.ts";

const policyBoundary: typeof policyEntry = policy;
const policyReverse: typeof policy = policyBoundary;
const adminBoundary: typeof adminEntry = admin;
const adminReverse: typeof admin = adminBoundary;
const profile: policyEntry.LeaderboardProfile = { role: "admin", leaderboard_excluded: false };
const decision: boolean = policy.isExcludedFromLeaderboard(profile);
const list: Promise<adminEntry.AdminLeaderboardUser[]> = admin.getAdminLeaderboardUsers(profile);
const saved: Promise<adminEntry.AdminLeaderboardUser> = admin.setAdminLeaderboardExcluded({ userId: "u", excluded: "false" }, profile);
// @ts-expect-error Policy directly reads a profile and does not guard null.
policy.isExcludedFromLeaderboard(null);
// @ts-expect-error Saving remains asynchronous.
const synchronous: adminEntry.AdminLeaderboardUser = admin.setAdminLeaderboardExcluded({}, null);
// @ts-expect-error Management DTOs expose boolean exclusion, not form strings.
const invalidDto: adminEntry.AdminLeaderboardUser = { userId: "u", userName: "user", isAdmin: false, excluded: "false" };
// @ts-expect-error The save body is an object even when authorization will reject it.
admin.setAdminLeaderboardExcluded(null, null);
void [policyBoundary, policyReverse, adminBoundary, adminReverse, decision, list, saved, synchronous, invalidDto];
