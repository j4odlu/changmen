import type { AccountEditFormState } from "@/components/account/accountEditFormState";
import type { AdminAccountDetail } from "@/types/admin";
import type { PlatformId } from "@/types/esport";
import {

  createAccountEditFormStateFromAdmin,
} from "@/components/account/accountEditFormState";
import { accountOrderDisplayName } from "@/shared/accountDisplayName";
import { PlatformAccount, resolveAccountPauseReason } from "@/models/platformAccount";

export function adminAccountToPlatformAccount(acc: AdminAccountDetail): PlatformAccount {
  const provider = (acc.platform || "OB") as PlatformId;
  const account = new PlatformAccount({
    accountId: acc.accountId,
    platformId: acc.platformId,
    platformName: acc.platformName,
    playerName: acc.playerName,
    provider,
    proxyId: acc.proxyId,
    gateway: acc.gateway,
    token: acc.token,
    referer: acc.referer,
    userAgent: acc.userAgent,
    cookie: acc.cookie,
    credit: acc.credit,
    currency: acc.currency,
    today: acc.today,
    orderCount: acc.orderCount,
    unsettle: acc.unsettle,
    maxBalance: acc.maxBalance,
    maxBalanceOdds: acc.maxBalanceOdds,
    minOdds: acc.minOdds,
    maxOdds: acc.maxOdds,
    minDefault: acc.minDefault,
    maxDefault: acc.maxDefault,
    totalProfit: acc.totalProfit,
    maxProfit: acc.maxProfit,
    maxOrder: acc.maxOrder,
    todayOrder: acc.todayOrder,
    pause: acc.pause,
    markupOnly: acc.markupOnly,
    noMarkup: acc.noMarkup,
    active: acc.active,
    workTimes: acc.workTimes,
    winBalance: acc.winBalance,
    maxWinBalance: acc.maxWinBalance,
    profit: acc.profit,
    maxBetCount: acc.maxBetCount,
    multiply: acc.multiply,
    game: acc.game,
    rateConfig: acc.rateConfig,
    description: acc.description,
    realName: acc.realName,
    mobile: acc.mobile,
    city: acc.city,
    lastOdds: acc.lastOdds,
    updateTime: acc.updateTime,
    balanceUpdatedAt: acc.balanceUpdatedAt,
    venueMemberId: acc.venueMemberId,
    venueAccountName: acc.venueAccountName,
  });
  account.balance = acc.balance;
  return account;
}

export interface AdminAccountDisplayRow {
  accountId: number;
  title: string;
  pauseReason: string | false;
  form: AccountEditFormState;
  proxyOptions: { label: string; value: number }[];
}

export function buildAdminDeletedAccountCards(accounts: readonly AdminAccountDetail[]) {
  return [...accounts]
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0) || b.accountId - a.accountId)
    .map((row) => {
      const reason = row.deleteDescription?.trim();
      const balanceDate = typeof row.balanceUpdatedAt === "number" && row.balanceUpdatedAt > 0
        ? new Date(row.balanceUpdatedAt) : null;
      return {
        account: adminAccountToPlatformAccount(row),
        deletedAt: row.deletedAt,
        balanceUpdatedAtText: balanceDate && Number.isFinite(balanceDate.getTime())
          ? balanceDate.toLocaleString() : "暂无记录",
        deletionLabel: row.deletionType === "loss" ? "账户被黑自动删除"
          : row.deletionType === "manual" ? "正常删除" : reason ? "其他原因删除" : "删除原因未记录",
      };
    });
}

export function buildAdminDeletedAccountGroups(accounts: readonly AdminAccountDetail[]) {
  const groups = new Map<string, ReturnType<typeof buildAdminDeletedAccountCards>>();
  for (const card of buildAdminDeletedAccountCards(accounts)) {
    const date = card.deletedAt ? new Date(card.deletedAt) : null;
    const month = date && Number.isFinite(date.getTime())
      ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
      : "删除月份未知";
    const cards = groups.get(month) ?? [];
    cards.push(card);
    groups.set(month, cards);
  }
  return [...groups].map(([month, cards]) => ({ month, cards }));
}

export function buildAdminDeletedAccountCategories(accounts: readonly AdminAccountDetail[]) {
  const groups = buildAdminDeletedAccountGroups(accounts);
  return [
    { label: "正常删除", type: "info" as const },
    { label: "账户被黑自动删除", type: "danger" as const },
    { label: "其他原因删除", type: "warning" as const },
    { label: "删除原因未记录", type: "warning" as const },
  ].map((category) => {
    const months = groups.map(group => ({ ...group, cards: group.cards.filter(card => card.deletionLabel === category.label) }))
      .filter(group => group.cards.length);
    return { ...category, months, count: months.reduce((sum, group) => sum + group.cards.length, 0) };
  }).filter(category => category.count);
}

export function buildAdminAccountDisplayRows(accounts: AdminAccountDetail[]): AdminAccountDisplayRow[] {
  return accounts.map((acc) => {
    const provider = acc.platform || acc.platformName || "—";
    const pauseReason = resolveAccountPauseReason(acc);
    return {
      accountId: acc.accountId,
      title: `${provider} / ${accountOrderDisplayName(acc) || acc.platformName || acc.accountId}`,
      pauseReason,
      form: createAccountEditFormStateFromAdmin(acc),
      proxyOptions: [
        {
          label: acc.proxyId ? `代理 #${acc.proxyId}` : "无代理",
          value: acc.proxyId ?? 0,
        },
      ],
    };
  });
}
