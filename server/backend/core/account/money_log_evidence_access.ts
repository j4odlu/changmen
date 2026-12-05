import type { PermissionProfile } from "../auth/admin_auth.js";
import { fetchMoneyLogEvidence } from "@changmen/db";
import { assertLeaderOrAdmin } from "../auth/admin_auth.js";
import { getVisibleUserIds } from "../auth/role_filter.js";

export async function getUserMoneyLogEvidence(logId: unknown, userId: string) {
  if (!userId)
    throw new Error("请先登录");
  return fetchMoneyLogEvidence(Number(logId), { userId });
}

export async function getAdminMoneyLogEvidence(logId: unknown, caller: PermissionProfile) {
  assertLeaderOrAdmin(caller);
  const visible = await getVisibleUserIds(caller);
  return fetchMoneyLogEvidence(Number(logId), visible ? { userIds: [...visible] } : {});
}
