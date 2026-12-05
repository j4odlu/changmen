/// <reference path="../../../../rds/admin_notification_contracts.d.ts" />
import type { NotificationOrderRow, AdminOrderTelegramInput } from "./order_notify.js";

import * as sb from "@changmen/db";
import { isPbHashOrder } from "@changmen/db";
import { isAdminNotifyEnabled, sendAdminNotify } from "./telegram.js";
import { formatCnTime } from "./user_log_lookup.js";

const ARB_LINK_MIN = 1_000_000_000_000;
const DEFAULT_MAX_AGE_MIN = 120;

function isOrderNotifyEnabled(): boolean {
  if (!isAdminNotifyEnabled())
    return false;
  // 默认关：下单提醒不再抄送管理员；显式 =1 才开落库推送
  if (String(process.env.TELEGRAM_ORDER_NOTIFY ?? "0").trim() === "0")
    return false;
  return true;
}

function maxNotifyAgeMs(): number {
  const n = Number(process.env.TELEGRAM_ORDER_NOTIFY_MAX_AGE_MIN);
  const min = Number.isFinite(n) && n > 0 ? n : DEFAULT_MAX_AGE_MIN;
  return min * 60 * 1000;
}

function escapeHtml(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function stripHtml(s: unknown): string {
  return String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function linkTypeLabel(link: unknown): "套利" | "单边" | "hash" {
  const n = Number(link);
  if (Number.isFinite(n) && n >= ARB_LINK_MIN)
    return "套利";
  if (Number.isFinite(n) && n < 0)
    return "单边";
  return "hash";
}

/** 展示 LinkID：原样数字字符串（负数为单边，对齐前端 formatLinkId） */
export function formatLinkId(link: unknown): string {
  const n = Number(link);
  if (!Number.isFinite(n) || n === 0)
    return "—";
  return String(n);
}

export function shouldNotifyOrderCreateAt(createAt: unknown, now: number = Date.now()): boolean {
  const ts = Number(createAt) || 0;
  if (!ts)
    return false;
  return ts >= now - maxNotifyAgeMs();
}

/** 与 DB 读路径一致：仅 PB hash 占位单不通知 */
export function isExternalLink(link: unknown, provider?: unknown): boolean {
  return isPbHashOrder(link, provider);
}

export function shouldNotifyAdminOrder(link: unknown, createAt: unknown, provider?: unknown, now: number = Date.now()): boolean {
  if (isPbHashOrder(link, provider))
    return false;
  return shouldNotifyOrderCreateAt(createAt, now);
}

function findPlayerLabel(_profile: unknown, playerId: unknown, provider: unknown): string {
  return `#${playerId}/${provider || ""}`;
}

async function resolvePlayerLabel(userId: unknown, playerId: unknown, provider: unknown): Promise<string> {
  const player = await sb.fetchPlayerById(playerId);
  if (player && String(player.ownerUserId || "") === String(userId || "")) {
    const playerName = String(player.playerName || "").trim();
    const platform = String(player.platformName || player.provider || provider || "").trim();
    if (playerName && platform)
      return `${platform}/${playerName}`;
    if (playerName)
      return playerName;
    if (platform)
      return platform;
  }
  return `#${playerId}`;
}

export function formatAdminOrderTelegramBody({
  userName,
  playerLabel,
  order,
}: AdminOrderTelegramInput): string {
  const match = stripHtml(order.match);
  const bet = stripHtml(order.bet);
  const item = stripHtml(order.item);
  const status = String(order.status || "None");
  const linkLabel = linkTypeLabel(order.link);
  const lines = [
    `<b>📋 新订单 · ${escapeHtml(userName || "用户")}</b>`,
    `${escapeHtml(playerLabel)} · ${escapeHtml(String(order.provider || ""))}`,
    `<blockquote>`,
    escapeHtml(match || "—"),
    `${escapeHtml(bet || "—")} / ${escapeHtml(item || "—")}`,
    `买入时间：${escapeHtml(formatCnTime(order.create_at ?? order.createAt))}`,
    `金额：${Math.round(Number(order.bet_money) || 0)} @ ${Number(order.odds) || 0}`,
    `盈亏：${Math.round(Number(order.money) || 0)} · 状态：${escapeHtml(status)}`,
    `类型：${linkLabel} · LinkID：${escapeHtml(formatLinkId(order.link))} · 单号：${escapeHtml(String(order.order_id || ""))}`,
    `</blockquote>`,
  ];
  return lines.join("\n");
}

/** RDS orders 表新行 → 管理员 Telegram */
export async function notifyNewOrdersFromRows(dbRows?: readonly NotificationOrderRow[] | null): Promise<void> {
  if (!isOrderNotifyEnabled() || !dbRows?.length)
    return;

  const profileCache = new Map<string, Record<string, unknown> | null>();
  for (const order of dbRows) {
    if (!shouldNotifyAdminOrder(order.link, order.create_at, order.provider))
      continue;

    const userId = String(order.user_id || "");
    if (!userId)
      continue;

    let profile = profileCache.get(userId);
    if (!profile) {
      profile = await sb.fetchProfileById(userId);
      profileCache.set(userId, profile);
    }
    const userName = String(profile?.user_name || userId).trim();
    const playerLabel = await resolvePlayerLabel(userId, order.player_id, order.provider);
    const text = formatAdminOrderTelegramBody({ userName, playerLabel, order });
    const res = await sendAdminNotify(text, "HTML", "新订单");
    if (!res.ok) {
      console.warn("[admin-tools:order]", res.msg || "send failed");
    }
  }
}

/** 不阻塞 upsertOrders */
export function enqueueNewOrdersFromRows(dbRows?: readonly NotificationOrderRow[] | null): void {
  if (!isOrderNotifyEnabled() || !dbRows?.length)
    return;
  notifyNewOrdersFromRows(dbRows).catch((err) => {
    console.warn("[admin-tools:order]", err instanceof Error ? err.message : String(err));
  });
}
