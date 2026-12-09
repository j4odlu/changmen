import type { AccountRecord, CreateTagPlatformIdentity, CreateTagPlatformResult, UpdateBalanceResult } from "@changmen/client-core/types/account";
import type { MoneyLogRow, PageResult, TagPlatformRow } from "@/types/esport";
import { normalizeAccountMultiplyField } from "@changmen/shared/account_multiply";
import { post, unwrap } from "@/api/client";
import { ACCOUNT_KEY, getData, saveData, updateBalance as vtUpdateBalance } from "@/api/vt";
import { formatPbDateTime } from "@changmen/client-core/shared/format";

/** [A8 可证实] Io.loadAccounts → Vt.getData("ACCOUNT") */
export async function getAccounts(): Promise<AccountRecord[]> {
  const rows = (await getData<AccountRecord[]>(ACCOUNT_KEY)) ?? [];
  if (!Array.isArray(rows))
    return [];
  return rows.filter(row => row.accountId);
}

/** [A8 可证实] Io.saveAccounts → Vt.saveData("ACCOUNT", JSON.stringify(...)) */
export async function saveAccounts(accounts: AccountRecord[]): Promise<boolean> {
  const payload = accounts
    .filter(a => a.accountId)
    .map(a => normalizeAccountMultiplyField(a));
  await saveData(ACCOUNT_KEY, JSON.stringify(payload));
  return true;
}

export type SportObAccountPatch = {
  accountId: number;
  token?: string;
  gateway?: string;
  referer?: string;
  venueMemberId?: string;
  venueAccountName?: string;
  clear?: boolean;
};

/** [changmen 扩展] 只写 OB 体育凭证，不走 ACCOUNT.token */
export async function saveSportAccount(accounts: SportObAccountPatch[]): Promise<boolean> {
  const res = await post<boolean>(
    "Client_SaveSportAccount",
    { accounts },
    "",
    { errorTip: false },
  );
  return res.success === 1;
}

/** [A8 可证实] Vt.updateBalance → Client_UpdateBalance */
export async function updateBalance(
  playerId: number,
  balance?: number,
): Promise<UpdateBalanceResult | undefined> {
  return vtUpdateBalance(playerId, balance);
}

/** [changmen 扩展] PM 余额：VPS 直连 CLOB，不经 http-relay */
export async function refreshPmBalance(
  playerId: number,
): Promise<AccountRecord | undefined> {
  const res = await post<AccountRecord>(
    "Pm_RefreshBalance",
    { playerId },
    "",
    { errorTip: false },
  );
  return res.success === 1 && res.info ? res.info : undefined;
}

/** [changmen 扩展] PF 余额刷新回包（账本字段；非整行 ACCOUNT；无 A8 credit） */
export type PfBalanceInfo = {
  accountId: number;
  balance: number;
  currency: string;
  totalProfit?: number;
  unsettle?: number;
  orderCount?: number;
  settledPnl?: number;
  openStake?: number;
};

/** [changmen 扩展] PF：只读 RDS total_balance（可顺带结算）；禁止 Client_UpdateBalance */
export async function refreshPfBalance(
  playerId: number,
): Promise<PfBalanceInfo | undefined> {
  const res = await post<PfBalanceInfo>(
    "Pf_RefreshBalance",
    { playerId },
    "",
    { errorTip: false },
  );
  return res.success === 1 && res.info ? res.info : undefined;
}

export async function deletePlayer(playerId: number, description = "") {
  unwrap(await post<unknown>("Client_DeletePlayer", { playerId, description }));
}

export async function saveMoneyLog(body: Record<string, unknown>) {
  return (await saveMoneyLogWithResult(body)).saved;
}

export async function saveMoneyLogWithResult(body: Record<string, unknown>): Promise<{ saved: boolean; accountDeleted: boolean }> {
  const payload = { ...body };
  if (typeof payload.createAt === "number") {
    payload.createAt = formatPbDateTime(new Date(payload.createAt));
  }
  try {
    const result = unwrap(await post<{ accountDeleted?: boolean }>("Client_SaveMoneyLog", payload));
    return { saved: true, accountDeleted: result?.accountDeleted === true };
  }
  catch {
    return { saved: false, accountDeleted: false };
  }
}

export async function deleteMoneyLog(body: Record<string, unknown>) {
  return unwrap(await post<unknown>("Client_DeleteMoneyLog", body));
}

export async function getMoneyLogs(body: Record<string, unknown> = {}) {
  return unwrap(await post<PageResult<MoneyLogRow>>("Client_GetMoneyLogs", body));
}

export async function getMoneyLog(logId: number) {
  return unwrap(await post<MoneyLogRow>("Client_GetMoneyLog", { logId }));
}

export async function createTagPlatform(
  platformName: string,
  identity: CreateTagPlatformIdentity,
) {
  const body = typeof identity === "string"
    ? { platform: platformName, playerName: identity }
    : {
        platform: platformName,
        playerName: identity.playerName,
        venueMemberId: identity.venueMemberId,
        provider: identity.provider,
      };
  return unwrap(
    await post<CreateTagPlatformResult>("Client_CreateTagPlatform", body),
  );
}

export async function getTagPlatforms() {
  return unwrap(await post<TagPlatformRow[]>("Client_GetTagPlatforms"));
}
