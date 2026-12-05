/**
 * 管理端「订单和用户维护」只读诊断：共用投注账号、order_id 重复。
 */
import { readSharedVenueAccountRows, readDuplicateOrderRows } from "@changmen/db/admin_maintenance.js";

import type { SharedVenueAccountGroup, SharedVenueAccountsReport, DuplicateOrderGroup, DuplicateOrderIdsReport, AdminMaintenanceReport, DiagnosticBuckets } from "./admin_maintenance.js";

type RawSharedVenueRow = Record<string, unknown>;
interface RawDuplicateRow extends Record<string, unknown> {
  ids?: readonly unknown[] | null;
  names?: readonly unknown[] | null;
  user_ids?: readonly unknown[] | null;
  user_names?: readonly unknown[] | null;
  player_ids?: readonly unknown[] | null;
  providers?: readonly unknown[] | null;
  statuses?: readonly unknown[] | null;
  moneys?: readonly unknown[] | null;
}
interface RawDuplicateGroups {
  sameUser: { rows?: readonly RawDuplicateRow[] | null };
  crossUser: { rows?: readonly RawDuplicateRow[] | null };
}

function dayKeyShanghai(ms: unknown): string {
  const n = Number(ms) || 0;
  if (!n)
    return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(n));
}

function suggestSharedVenue(group: SharedVenueAccountGroup): string {
  const activeUsers = group.activeUsers || [];
  const users = group.users || [];
  if (activeUsers.length > 1) {
    return `两边都还活跃：立刻只留一个用户继续使用该场馆账号，另一侧删除活跃卡，并清理非主人侧的撞车订单。建议主人：${activeUsers.join(" / ")} 中择一。`;
  }
  if (activeUsers.length === 1) {
    const owner = activeUsers[0];
    const others = users.filter(u => u !== owner);
    return `现仅 ${owner} 活跃。建议：确认归属归 ${owner}；${others.join("、") || "其他用户"} 侧已删账号不要再加回；若有跨用户同 order_id 订单，删非 ${owner} 侧副本。`;
  }
  return `当前无活跃占用（均已软删）。venue_account_key 含已删互斥：仅原主人可通过「添加账号」复活；他人抢加会被拒绝。`;
}

function suggestOrderDup(group: DuplicateOrderGroup): string {
  if (group.kind === "same_user") {
    return `同用户多行同 order_id（多 player_id）。建议：保留较新写入或非 Reject 的一行，删除其余重复行；并检查是否删号重加导致。`;
  }
  const names = (group.users || []).join(" + ");
  return `跨用户共用场馆单号（${names}）。建议：按场馆账号现归属只保留主人用户订单，删除另一用户同 order_id 副本；同时拆开共用投注账号，避免继续双记。`;
}

/** 跨用户（含软删）共用同一 venue_account_key */
export async function listSharedVenueAccounts(): Promise<SharedVenueAccountsReport> {
  const rows = await readSharedVenueAccountRows() as readonly RawSharedVenueRow[] | null | undefined;

  const byKey = new Map<string, SharedVenueAccountGroup>();
  for (const r of rows || []) {
    const key = String(r.key || "");
    if (!byKey.has(key)) {
      byKey.set(key, {
        venueAccountKey: key,
        provider: String(r.provider || ""),
        venueMemberId: String(r.venue_member_id || ""),
        users: [],
        activeUsers: [],
        bothActive: false,
        players: [],
        suggestion: "",
      });
    }
    const g = byKey.get(key)!;
    const userName = String(r.user_name || "");
    const deleted = Boolean(r.deleted);
    g.players.push({
      playerId: Number(r.player_id) || 0,
      userId: String(r.user_id || ""),
      userName,
      platformName: String(r.platform_name || ""),
      playerName: String(r.player_name || ""),
      venueMemberId: String(r.venue_member_id || ""),
      venueAccountName: String(r.venue_account_name || "").trim() || undefined,
      deleted,
      createdAt: Number(r.created_at) || 0,
      deletedAt: r.deleted_at != null ? Number(r.deleted_at) : null,
      orderCount: Number(r.order_count) || 0,
    });
  }

  const list: SharedVenueAccountGroup[] = [];
  for (const g of byKey.values()) {
    g.users = [...new Set(g.players.map(p => p.userName))].sort((a, b) => a.localeCompare(b, "zh"));
    g.activeUsers = [...new Set(g.players.filter(p => !p.deleted).map(p => p.userName))]
      .sort((a, b) => a.localeCompare(b, "zh"));
    g.bothActive = g.activeUsers.length > 1;
    g.suggestion = suggestSharedVenue(g);
    list.push(g);
  }
  list.sort((a, b) => {
    if (a.bothActive !== b.bothActive)
      return a.bothActive ? -1 : 1;
    return a.users.join(",").localeCompare(b.users.join(","), "zh")
      || a.venueAccountKey.localeCompare(b.venueAccountKey);
  });

  return {
    generatedAt: Date.now(),
    total: list.length,
    bothActive: list.filter(g => g.bothActive).length,
    list,
  };
}

/**
 * order_id 重复：
 * - same_user：同用户多行
 * - cross_user：跨用户
 */
export async function listDuplicateOrderIds(): Promise<DuplicateOrderIdsReport> {
  const { sameUser, crossUser } = await readDuplicateOrderRows() as RawDuplicateGroups;

  const mapSame = (sameUser.rows || []).map((r) => {
    const group: DuplicateOrderGroup = {
      kind: "same_user",
      orderId: String(r.oid || ""),
      users: [String(r.user_name || r.user_id || "")],
      userIds: [String(r.user_id || "")],
      count: Number(r.n) || 0,
      day: dayKeyShanghai(r.min_at),
      createAt: Number(r.min_at) || 0,
      rows: (r.ids || []).map((id, i) => ({
        id: Number(id) || 0,
        userId: String(r.user_id || ""),
        userName: String(r.user_name || ""),
        playerId: Number(r.player_ids?.[i]) || 0,
        provider: String(r.providers?.[i] || ""),
        status: String(r.statuses?.[i] || ""),
        money: Number(r.moneys?.[i]) || 0,
      })),
      suggestion: "",
    };
    group.suggestion = suggestOrderDup(group);
    return group;
  });

  const mapCross = (crossUser.rows || []).map((r) => {
    const names = (r.names || []).map(String);
    const group: DuplicateOrderGroup = {
      kind: "cross_user",
      orderId: String(r.oid || ""),
      users: names,
      userIds: [...new Set((r.user_ids || []).map(String))],
      count: Number(r.n) || 0,
      day: dayKeyShanghai(r.min_at),
      createAt: Number(r.min_at) || 0,
      rows: (r.ids || []).map((id, i) => ({
        id: Number(id) || 0,
        userId: String(r.user_ids?.[i] || ""),
        userName: String(r.user_names?.[i] || ""),
        playerId: Number(r.player_ids?.[i]) || 0,
        provider: String(r.providers?.[i] || ""),
        status: String(r.statuses?.[i] || ""),
        money: Number(r.moneys?.[i]) || 0,
      })),
      suggestion: "",
    };
    group.suggestion = suggestOrderDup(group);
    return group;
  });

  const byPair: DiagnosticBuckets = {};
  for (const g of mapCross) {
    const pair = g.users.join(" + ");
    byPair[pair] = (byPair[pair] as number || 0) + 1;
  }
  const byDay: DiagnosticBuckets = {};
  for (const g of [...mapSame, ...mapCross]) {
    const d = g.day || "unknown";
    byDay[d] = (byDay[d] as number || 0) + 1;
  }

  return {
    generatedAt: Date.now(),
    sameUserTotal: mapSame.length,
    crossUserTotal: mapCross.length,
    byPair,
    byDay,
    sameUser: mapSame,
    crossUser: mapCross,
  };
}

/** 一次拉取两块诊断（管理端首页用） */
export async function getAdminMaintenanceReport(): Promise<AdminMaintenanceReport> {
  const [sharedVenueAccounts, duplicateOrderIds] = await Promise.all([
    listSharedVenueAccounts(),
    listDuplicateOrderIds(),
  ]);
  const tips: string[] = [];
  if (sharedVenueAccounts.bothActive > 0) {
    tips.push(`有 ${sharedVenueAccounts.bothActive} 个场馆账号被多名用户同时活跃占用，请优先处理。`);
  }
  else if (sharedVenueAccounts.total > 0) {
    tips.push(`发现 ${sharedVenueAccounts.total} 个场馆账号曾跨用户使用（含软删），无两边同时活跃。`);
  }
  else {
    tips.push("未发现跨用户共用投注账号。");
  }
  if (duplicateOrderIds.crossUserTotal > 0) {
    tips.push(`跨用户 order_id 重复 ${duplicateOrderIds.crossUserTotal} 组，排行/报表会双计，建议按主人清理副本。`);
  }
  if (duplicateOrderIds.sameUserTotal > 0) {
    tips.push(`同用户 order_id 重复 ${duplicateOrderIds.sameUserTotal} 组，多为删号重加，建议去重。`);
  }
  if (!duplicateOrderIds.crossUserTotal && !duplicateOrderIds.sameUserTotal) {
    tips.push("未发现 order_id 重复。");
  }
  tips.push("含已删 venue_account_key 互斥：删号后他人不可抢加；原主人通过「添加账号」复活同一 player。");

  return {
    generatedAt: Date.now(),
    tips,
    sharedVenueAccounts,
    duplicateOrderIds,
  };
}
