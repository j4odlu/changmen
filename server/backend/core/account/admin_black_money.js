import { fetchAdminBlackMoney } from "@changmen/db";
import { resolveAccountCurrency } from "@changmen/shared/currency";
import { assertLeaderOrAdmin } from "../auth/admin_auth.js";
import { getAdminMonthReportScope } from "../auth/role_filter.js";

function monthBounds(value) {
  const now = new Date();
  const text = String(value || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text);
  if (!match)
    throw new Error("月份格式必须为 YYYY-MM");
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 100)
    throw new Error("月份无效");
  return { startAt: new Date(year, month - 1, 1).getTime(), endAt: new Date(year, month, 1).getTime() };
}
export async function listAdminBlackMoney(body, caller) {
  if (!caller?.readTeamIds?.length) assertLeaderOrAdmin(caller);
  const scope = await getAdminMonthReportScope(caller, { userId: body.userId, teamId: body.teamId });
  if (scope.error)
    throw new Error(scope.error);
  const { startAt, endAt } = monthBounds(body.month);
  const pageIndex = Math.max(1, Math.floor(Number(body.pageIndex) || 1));
  const pageSize = Math.min(200, Math.max(1, Math.floor(Number(body.pageSize) || 20)));
  if (!Number.isSafeInteger(pageIndex) || !Number.isSafeInteger(pageSize) || !Number.isSafeInteger((pageIndex - 1) * pageSize))
    throw new Error("分页参数无效");
  const result = await fetchAdminBlackMoney({
    userId: scope.userId,
    userIds: scope.userIds,
    startAt,
    endAt,
    provider: String(body.provider || "").trim(),
    keyword: String(body.keyword || "").trim().slice(0, 200),
    pageIndex,
    pageSize,
  });
  return {
    ...result,
    pageIndex,
    pageSize,
    list: result.list.map(row => ({
      id: Number(row.id),
      userId: String(row.user_id),
      userName: String(row.user_name || ""),
      playerId: Number(row.player_id),
      playerName: String(row.player_name || ""),
      platformName: String(row.platform_name || ""),
      provider: String(row.provider || ""),
      accountBalance: row.account_balance != null && Number.isFinite(Number(row.account_balance))
        ? Number(row.account_balance)
        : null,
      accountCurrency: resolveAccountCurrency(row.provider, row.account_currency),
      balanceUpdatedAt: Number.isSafeInteger(row.balance_updated_at) && row.balance_updated_at > 0
        && Number.isFinite(new Date(row.balance_updated_at).getTime())
        ? row.balance_updated_at
        : null,
      money: Number(row.money) || 0,
      currency: String(row.currency || "CNY"),
      description: String(row.description || ""),
      createAt: Number(row.create_at),
      updatedAt: Number(row.updated_at),
    })),
  };
}
