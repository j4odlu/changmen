import type { DiagnosticOrderRow, RawOrderMetadata, PositionSellEvent, NormalizedOrderRow, LookupPayloadInput, AdminOrderLogPayload, DiagnosticOrderRecord, DirectObservationResult, LookupReportInput, ObservationQuery, ObservationSummary } from "./payload.js";
interface RawSellEvent { id?: unknown; at?: unknown; shares?: unknown; price?: unknown; proceeds?: unknown; pnl?: unknown; origin?: unknown; status?: unknown }

import { linkTypeLabel } from "./rules.js";
import { buildPlatformSections, buildOrderSections, buildLegSections } from "./sections.js";
import { summarizeOrderObservations } from "../order_observation.js";

export function normalizeOrderRow(row: unknown): NormalizedOrderRow | null {
  if (!row)
    return null;
  const raw: RawOrderMetadata = (row as DiagnosticOrderRow).raw && typeof (row as DiagnosticOrderRow).raw === "object" && !Array.isArray((row as DiagnosticOrderRow).raw) ? (row as DiagnosticOrderRow).raw as RawOrderMetadata : {};
  const pfSide = String(raw.pfSide || raw.PfSide || "").toLowerCase();
  const pmSide = String(raw.pmSide || raw.PmSide || "").toLowerCase();
  const pmSellProceeds = Number(raw.pmSellProceeds ?? raw.PmSellProceeds);
  const pfSellProceeds = Number(raw.pfSellProceeds ?? raw.PfSellProceeds);
  const pe = raw.positionEvents && typeof raw.positionEvents === "object" && !Array.isArray(raw.positionEvents)
    ? raw.positionEvents as { sells?: unknown }
    : null;
  const sellsRaw = pe && Array.isArray(pe.sells) ? pe.sells : null;
  const positionEvents = sellsRaw && sellsRaw.length
    ? {
        sells: sellsRaw
          .map((ev) => {
            if (!ev || typeof ev !== "object")
              return null;
            const id = String((ev as RawSellEvent).id ?? "").trim();
            if (!id)
              return null;
            const out: PositionSellEvent = { id };
            if ((ev as RawSellEvent).at != null)
              out.at = Number((ev as RawSellEvent).at) || 0;
            if ((ev as RawSellEvent).shares != null)
              out.shares = Number((ev as RawSellEvent).shares);
            if ((ev as RawSellEvent).price != null)
              out.price = Number((ev as RawSellEvent).price);
            if ((ev as RawSellEvent).proceeds != null)
              out.proceeds = Number((ev as RawSellEvent).proceeds);
            if ((ev as RawSellEvent).pnl != null)
              out.pnl = Number((ev as RawSellEvent).pnl);
            const origin = String((ev as RawSellEvent).origin || "").toLowerCase();
            if (origin === "changmen" || origin === "external")
              out.origin = origin;
            if ((ev as RawSellEvent).status != null)
              out.status = String((ev as RawSellEvent).status);
            return out;
          })
          .filter(Boolean) as PositionSellEvent[],
      }
    : undefined;
  return {
    orderId: String((row as DiagnosticOrderRow).order_id),
    link: Number((row as DiagnosticOrderRow).link) || 0,
    provider: (row as DiagnosticOrderRow).provider,
    playerId: (row as DiagnosticOrderRow).player_id,
    match: (row as DiagnosticOrderRow).match,
    bet: (row as DiagnosticOrderRow).bet,
    item: (row as DiagnosticOrderRow).item,
    odds: Number((row as DiagnosticOrderRow).odds) || 0,
    betMoney: Number((row as DiagnosticOrderRow).bet_money) || 0,
    money: Number((row as DiagnosticOrderRow).money) || 0,
    status: (row as DiagnosticOrderRow).status,
    createAt: Number((row as DiagnosticOrderRow).create_at) || 0,
    pfSide: pfSide === "buy" || pfSide === "sell" ? pfSide : undefined,
    pmSide: pmSide === "buy" || pmSide === "sell" ? pmSide : undefined,
    ...(Number.isFinite(pmSellProceeds) ? { pmSellProceeds } : {}),
    ...(Number.isFinite(pfSellProceeds) ? { pfSellProceeds } : {}),
    ...(positionEvents?.sells?.length ? { positionEvents } : {}),
  };
}

/** 管理端 API：不含 logsRaw */
export function toAdminOrderLogPayload<R extends LookupPayloadInput>(result: R): R | AdminOrderLogPayload {
  if (!result.ok)
    return result;
  const orders = result.orders || [];
  const logs = result.logs || [];
  const unrelatedLogs = result.unrelatedLogs || [];
  return {
    ok: true,
    user: result.user,
    anchor: result.anchor,
    link: result.link,
    linkType: result.linkType,
    groupLabel: result.groupLabel,
    logWindow: result.logWindow,
    observation: result.observation,
    diagnosticSource: result.diagnosticSource,
    legacyLogsLoaded: result.legacyLogsLoaded,
    ordersQueried: result.ordersQueried,
    orders,
    logs,
    unrelatedLogs,
    logStats: result.logStats || {
      total: logs.length,
      related: logs.length,
      unrelated: unrelatedLogs.length,
      truncated: false,
      limit: 0,
    },
    platforms: buildPlatformSections(orders, logs),
    orderSections: buildOrderSections(orders, logs),
    legSections: result.legacyLogsLoaded === false ? [] : buildLegSections(orders, logs, {
      groupLabel: result.groupLabel,
      linkType: result.linkType,
    }),
  };
}

/** [changmen 扩展] 精确观察查询，不推造订单或扩展旧日志时间窗。 */
export function diagnosticOrderRecords(orders: readonly DiagnosticOrderRow[]): DiagnosticOrderRecord[] {
  return orders.map(order => ({ orderId: String(order.order_id), provider: String(order.provider || ""),
    accountId: Number(order.player_id), linkId: Number(order.link) || 0, status: String(order.status || ""),
    shares: Number.isFinite(Number(order.raw?.pmShares)) ? Number(order.raw!.pmShares) || undefined : undefined,
    side: ["buy", "sell"].includes(order.raw?.pmSide as string) ? order.raw!.pmSide : undefined,
  }));
}

export function directObservationResult<Q extends ObservationQuery, A>(user: { id?: unknown; user_name?: unknown }, anchor: A, link: unknown, query: Q, orders: readonly DiagnosticOrderRow[], ordersQueried: unknown): DirectObservationResult<Q, A> {
  const observation = summarizeOrderObservations(query as Q & Record<string, unknown>, diagnosticOrderRecords(orders)) as unknown as Q & ObservationSummary;
  const times = observation.events.map(event => event.occurredAt);
  return { ok: true, user: { id: user.id, userName: user.user_name }, anchor, link,
    linkType: linkTypeLabel(link), groupLabel: "执行记录诊断", observation,
    diagnosticSource: "events", legacyLogsLoaded: false, ordersQueried,
    logWindow: { fromMs: Math.min(...times as number[]), toMs: Math.max(...times as number[]) },
    orders: orders.map(normalizeOrderRow).filter(Boolean) as NormalizedOrderRow[], logs: [], unrelatedLogs: [], logsRaw: [],
    logStats: { total: 0, related: 0, unrelated: 0, truncated: false, limit: 0 } };
}

/** CLI / 管理输出 */
export function formatLookupReport(result: LookupReportInput): string {
  if (!result.ok) {
    return [`错误: ${result.error}`, result.user! ? `用户: ${result.user!.userName}` : ""]
      .filter(Boolean)
      .join("\n");
  }

  const lines = [];
  lines.push(`用户: ${result.user!.userName} (${result.user!.id})`);
  lines.push(
    `锚点: ${result.anchor!.type}=${result.anchor!.value} · Link ${result.link} · ${result.linkType} · ${result.groupLabel}`,
  );
  lines.push(
    `日志窗口: ${formatCnTime(result.logWindow!.fromMs)} — ${formatCnTime(result.logWindow!.toMs)}`,
  );
  lines.push("");
  lines.push("── 订单 ──");
  for (const o of result.orders!) {
    lines.push(
      [
        formatCnTime(o.createAt),
        o.provider,
        o.status,
        `${o.item}@${o.odds}`,
        `¥${o.betMoney}`,
        `order=${o.orderId}`,
      ].join(" · "),
    );
  }
  lines.push("");
  lines.push(`── user_logs (${result.logs!.length}) ──`);
  for (const log of result.logs!) {
    lines.push(`${formatCnTime(log.createAt)} [${log.kind}] ${log.summary}`);
  }
  if (!result.logs!.length) {
    lines.push("（该时间窗内无 Client_SaveUserLog 记录）");
  }
  return lines.join("\n");
}

export function formatCnTime(ts: unknown): string {
  const n = Number(ts);
  if (!n)
    return "—";
  return new Date(n).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });
}
