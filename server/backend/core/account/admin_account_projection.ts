/**
 * 管理端账号投影（DTO），供 admin_service / admin_pf 共用，避免循环依赖。
 */
import { resolveAccountMultiply } from "@changmen/shared/account_multiply";
import { resolveAccountCurrency } from "@changmen/shared/currency";
import { stripPolymarketPrivateKeyFromToken } from "./pm_token_strip.js";


export interface AdminAccountRateDto {
  minOdds: number;
  maxOdds: number;
  rate: number;
}

export interface AdminAccountGameDto {
  betCount: number;
  profit: number;
  odds: string[];
}

export interface AdminAccountDto {
  accountId: number;
  platform: string;
  platformId: number;
  platformName: string;
  playerName: string;
  balance: number;
  credit: number;
  currency: ReturnType<typeof resolveAccountCurrency>;
  winBalance: number;
  unsettle: number;
  proxyId: number;
  pause: boolean;
  markupOnly: boolean;
  noMarkup: boolean;
  active: boolean;
  minOdds: number;
  maxOdds: number;
  minDefault: number;
  maxDefault: number;
  profit: number;
  maxProfit: number;
  maxBetCount: number;
  maxOrder: number;
  todayOrder: number;
  today: number;
  orderCount: number;
  totalProfit: number;
  maxBalance: number;
  maxWinBalance: number;
  description: string;
  realName: string;
  mobile: string;
  city: string;
  gateway: string | undefined;
  token: string | undefined;
  referer: string | undefined;
  userAgent: string | undefined;
  cookie: string | undefined;
  maxBalanceOdds: number;
  lastOdds: boolean;
  multiply: number;
  workTimes: string[];
  rateConfig: AdminAccountRateDto[];
  game: Record<string, AdminAccountGameDto>;
  gatewayHost: string;
  hasCredentials: boolean;
  updateTime: number;
  /** 最后成功获取余额的时间；不回退到账号 updated_at。 */
  balanceUpdatedAt?: number;
  venueMemberId: string | undefined;
  venueAccountName: string | undefined;
  deletedAt: number | null;
  deleted: boolean;
  /** [changmen 扩展] 数据库删除说明，与账号备注分开。 */
  deleteDescription?: string;
  deletionType?: "manual" | "loss";
}

interface RawRateEntry {
  minOdds?: unknown;
  maxOdds?: unknown;
  rate?: unknown;
}

interface RawGameEntry {
  betCount?: unknown;
  profit?: unknown;
  odds?: unknown;
}

type LegacyCurrencyResolver = (provider: unknown, raw: unknown) => ReturnType<typeof resolveAccountCurrency>;

/** 管理端账号：含 gateway/token（PM 已投影为落库 DTO）/referer 等（仅 Client_Admin*，需 is_admin） */
export function sanitizeAccountForAdmin(raw: unknown): AdminAccountDto | null {
  if (!raw || typeof raw !== "object")
    return null;
  const a = raw as Record<string, unknown>;
  const gateway = String(a.gateway ?? a.Gateway ?? "");
  let gatewayHost = "";
  if (gateway) {
    try {
      gatewayHost = new URL(gateway).host;
    }
    catch {
      gatewayHost = gateway.length > 48 ? `${gateway.slice(0, 45)}…` : gateway;
    }
  }
  const game = a.game && typeof a.game === "object" ? a.game as Record<string, RawGameEntry | null | undefined> : {};
  const provider = String(a.provider ?? a.Provider ?? a.platform ?? a.Platform ?? a.Type ?? "");
  let token = a.token ?? a.Token ? String(a.token ?? a.Token) : undefined;
  if (token && /polymarket|^pm$/i.test(provider.trim()))
    token = stripPolymarketPrivateKeyFromToken(token);
  return {
    accountId: Number(a.accountId ?? a.AccountId) || 0,
    platform: provider,
    platformId: Number(a.platformId ?? a.PlatformId) || 0,
    platformName: String(a.platformName ?? a.PlatformName ?? ""),
    playerName: String(a.playerName ?? a.PlayerName ?? ""),
    balance: Number(a.balance ?? a.Balance) || 0,
    credit: Number(a.credit ?? a.Credit) || 0,
    currency: (resolveAccountCurrency as LegacyCurrencyResolver)(
      a.provider ?? a.Provider ?? a.platform ?? a.Platform,
      a.currency ?? a.Currency,
    ),
    winBalance: Number(a.winBalance ?? a.WinBalance) || 0,
    unsettle: Number(a.unsettle ?? a.Unsettle) || 0,
    proxyId: Number(a.proxyId ?? a.ProxyId) || 0,
    pause: Boolean(a.pause ?? a.Pause),
    markupOnly: Boolean(a.markupOnly ?? a.MarkupOnly),
    noMarkup: Boolean(a.noMarkup ?? a.NoMarkup),
    active: Boolean(a.active ?? a.Active),
    minOdds: Number(a.minOdds ?? a.MinOdds) || 0,
    maxOdds: Number(a.maxOdds ?? a.MaxOdds) || 0,
    minDefault: Number(a.minDefault ?? a.MinDefault) || 0,
    maxDefault: Number(a.maxDefault ?? a.MaxDefault) || 0,
    profit: Number(a.profit ?? a.Profit) || 0,
    maxProfit: Number(a.maxProfit ?? a.MaxProfit) || 0,
    maxBetCount: Number(a.maxBetCount ?? a.MaxBetCount) || 0,
    maxOrder: Number(a.maxOrder ?? a.MaxOrder) || 0,
    todayOrder: Number(a.todayOrder ?? a.TodayOrder) || 0,
    today: Number(a.today ?? a.Today) || 0,
    orderCount: Number(a.orderCount ?? a.OrderCount) || 0,
    totalProfit: Number(a.totalProfit ?? a.TotalProfit) || 0,
    maxBalance: Number(a.maxBalance ?? a.MaxBalance) || 0,
    maxWinBalance: Number(a.maxWinBalance ?? a.MaxWinBalance) || 0,
    description: String(a.description ?? a.Description ?? ""),
    realName: String(a.realName ?? a.RealName ?? ""),
    mobile: String(a.mobile ?? a.Mobile ?? ""),
    city: String(a.city ?? a.City ?? ""),
    gateway: gateway || undefined,
    token,
    referer: a.referer ?? a.Referer ? String(a.referer ?? a.Referer) : undefined,
    userAgent: a.userAgent ?? a.UserAgent ? String(a.userAgent ?? a.UserAgent) : undefined,
    cookie: a.cookie ?? a.Cookie ? String(a.cookie ?? a.Cookie) : undefined,
    maxBalanceOdds: Number(a.maxBalanceOdds ?? a.MaxBalanceOdds) || 2,
    lastOdds: Boolean(a.lastOdds ?? a.LastOdds),
    multiply: resolveAccountMultiply(
      a.provider ?? a.Provider ?? a.platform ?? a.Platform,
      a.multiply ?? a.Multiply,
    ),
    workTimes: Array.isArray(a.workTimes) ? a.workTimes.map(String) : [],
    rateConfig: Array.isArray(a.rateConfig)
      ? (a.rateConfig as (RawRateEntry | null | undefined)[]).map(r => ({
          minOdds: Number(r?.minOdds) || 0,
          maxOdds: Number(r?.maxOdds) || 0,
          rate: Number(r?.rate) || 0,
        }))
      : [],
    game: Object.fromEntries(
      Object.entries(game).map(([name, g]) => [
        name,
        {
          betCount: Number(g?.betCount) || 0,
          profit: Number(g?.profit) || 0,
          odds: Array.isArray(g?.odds) ? g.odds.map(String) : [],
        },
      ]),
    ),
    gatewayHost,
    hasCredentials: Boolean(a.token ?? a.Token ?? a.cookie ?? a.Cookie),
    updateTime: Number(a.updateTime ?? a.UpdateTime) || 0,
    ...(typeof a.balanceUpdatedAt === "number" && Number.isFinite(a.balanceUpdatedAt) && a.balanceUpdatedAt > 0
      ? { balanceUpdatedAt: a.balanceUpdatedAt } : {}),
    venueMemberId: (() => {
      const v = a.venueMemberId ?? a.venueId;
      return v != null && String(v).trim() ? String(v).trim() : undefined;
    })(),
    venueAccountName: a.venueAccountName != null && String(a.venueAccountName).trim()
      ? String(a.venueAccountName).trim()
      : undefined,
    /** [changmen 扩展] players.deleted_at；有值即软删 */
    deletedAt: a.deletedAt != null ? Number(a.deletedAt) || null : null,
    deleted: Boolean(a.deleted) || a.deletedAt != null,
    ...(a.deleteDescription != null ? { deleteDescription: String(a.deleteDescription) } : {}),
    ...(a.deletionType === "manual" || a.deletionType === "loss" ? { deletionType: a.deletionType } : {}),
  };
}
