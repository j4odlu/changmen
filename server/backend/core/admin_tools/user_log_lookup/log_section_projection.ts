import type { DiagnosticOrderInput, DiagnosticLogInput } from "./rules.js";
import type { PlatformSection, OrderSection, DiagnosticLeg } from "./sections.js";
import type { LogSegment } from "./logs.js";
interface WorkingAttempt<O, L extends DiagnosticLogInput> { key: unknown; order: O | null; logs: L[]; logSegments: LogSegment<L>[]; side: string | null }
interface PlacedAttempt<O, L extends DiagnosticLogInput> extends WorkingAttempt<O, L> { order: O }
interface WorkingLeg<O, L extends DiagnosticLogInput> { key: string; legIndex: number; side: "Home" | "Away"; label: string; provider: unknown; attempts: WorkingAttempt<O, L>[] }

import { ARB_LINK_MIN, DEFAULT_LOG_PADDING_MS } from "./rules.js";
import { buildLogSegments } from "./logs.js";

/** 按平台分栏：先订单平台，再仅出现在日志里的平台，最后「其他」 */
export function buildPlatformSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined): PlatformSection<O, L>[] {
  const sections: PlatformSection<O, L>[] = [];
  const byKey = new Map<string, PlatformSection<O, L>>();

  const keyOf: (provider: unknown) => string = provider => (provider ? String(provider) : "__other__");
  const labelOf: (provider: unknown) => unknown = provider => provider || "其他";

  const touch = (provider: unknown) => {
    const key = keyOf(provider);
    if (!byKey.has(key)) {
      const section: PlatformSection<O, L> = {
        provider: provider || null,
        label: labelOf(provider),
        orders: [],
        logs: [],
      };
      byKey.set(key, section);
      sections.push(section);
    }
    return byKey.get(key)!;
  };

  for (const order of orders || []) {
    touch(order.provider).orders.push(order);
  }
  for (const log of logs || []) {
    touch(log.provider).logs.push(log);
  }

  for (const section of sections) {
    section.logs.sort((a, b) => (a.createAt as number) - (b.createAt as number));
  }

  return sections;
}

/**
 * 按订单分栏：每笔订单一列；同平台未成单尝试单独成列（provider · 未成单）
 */
export function buildOrderSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined): OrderSection<O, L>[] {
  const sortedOrders = [...(orders || [])].sort((a, b) => (a.createAt as number) - (b.createAt as number));
  const sections: OrderSection<O, L>[] = [];
  const byOrderId = new Map<unknown, OrderSection<O, L>>();
  const ordersByProvider = new Map<unknown, O[]>();

  for (const order of sortedOrders) {
    const section: OrderSection<O, L> = {
      key: order.orderId,
      label: String(order.provider || "未知"),
      order,
      logs: [],
    };
    sections.push(section);
    byOrderId.set(order.orderId, section);
    const prov = order.provider;
    if (!ordersByProvider.has(prov))
      ordersByProvider.set(prov, []);
    ordersByProvider.get(prov)!.push(order);
  }

  const orphanByProvider = new Map<string, OrderSection<O, L>>();
  const touchOrphan = (provider: unknown) => {
    const key = provider ? String(provider) : "__other__";
    if (!orphanByProvider.has(key)) {
      const section: OrderSection<O, L> = {
        key: `orphan:${key}`,
        label: provider ? `${provider} · 未成单` : "其他",
        order: null,
        logs: [],
      };
      orphanByProvider.set(key, section);
      sections.push(section);
    }
    return orphanByProvider.get(key)!;
  };

  for (const log of logs || []) {
    const orderId = log.orderId || log.matchedOrderId ? String(log.orderId || log.matchedOrderId) : null;
    if (orderId && byOrderId.has(orderId)) {
      byOrderId.get(orderId)!.logs.push(log);
      continue;
    }

    const provider = log.provider;
    const pool = provider ? ordersByProvider.get(provider) : null;

    if (!pool?.length) {
      touchOrphan(provider).logs.push(log);
      continue;
    }
    if (pool.length === 1) {
      byOrderId.get(pool[0].orderId)!.logs.push(log);
      continue;
    }

    let best = pool[0];
    let bestDist = Math.abs((log.createAt as number) - (best.createAt as number));
    for (const o of pool.slice(1)) {
      const dist = Math.abs((log.createAt as number) - (o.createAt as number));
      if (dist < bestDist) {
        bestDist = dist;
        best = o;
      }
    }
    byOrderId.get(best.orderId)!.logs.push(log);
  }

  for (const section of sections) {
    section.logs.sort((a, b) => (a.createAt as number) - (b.createAt as number));
  }

  return sections
    .filter(s => s.order || s.logs.length > 0)
    .sort((a, b) => {
      if (a.order && b.order)
        return (a.order.createAt as number) - (b.order.createAt as number);
      if (a.order)
        return -1;
      if (b.order)
        return 1;
      return ((a.logs[0]?.createAt as number) || 0) - ((b.logs[0]?.createAt as number) || 0);
    });
}

export function sideDisplayLabel(side: unknown): "主队" | "客队" | "未知" {
  if (side === "Home")
    return "主队";
  if (side === "Away")
    return "客队";
  return "未知";
}

function formatLegLabel(side: unknown): string {
  return sideDisplayLabel(side);
}

function inferTargetFromLogs(logs: readonly DiagnosticLogInput[] | null | undefined, provider: unknown = null): string | null {
  const list = logs || [];
  const preferred = provider
    ? list.filter(log => !log.provider || String(log.provider) === String(provider))
    : list;
  for (const log of preferred) {
    if (log.target === "Home" || log.target === "Away")
      return log.target;
  }
  for (const log of preferred) {
    const m = String(log.summary || "").match(/\s(Home|Away)@/);
    if (m)
      return m[1];
  }
  if (preferred !== list)
    return inferTargetFromLogs(list);
  return null;
}

function createSideLegs<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(): WorkingLeg<O, L>[] {
  return [
    { key: "leg-home", legIndex: 0, side: "Home", label: "主队", provider: null, attempts: [] },
    { key: "leg-away", legIndex: 1, side: "Away", label: "客队", provider: null, attempts: [] },
  ];
}

function legIndexForSide(side: unknown): 0 | 1 {
  return side === "Away" ? 1 : 0;
}

function touchLegProvider<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(leg: WorkingLeg<O, L>, provider: unknown): void {
  if (!provider)
    return;
  if (!leg.provider) {
    leg.provider = provider;
    return;
  }
  if ((leg.provider as string).includes(provider as string))
    return;
  leg.provider = `${leg.provider}/${provider}`;
}

function refreshLegLabels<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(legs: WorkingLeg<O, L>[]): void {
  for (const leg of legs) {
    leg.label = formatLegLabel(leg.side);
  }
}

function resolveLegIndexByProvider<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(provider: unknown, legs: WorkingLeg<O, L>[]): number {
  if (!provider)
    return legs[0].attempts.length <= legs[1].attempts.length ? 0 : 1;
  for (let i = 0; i < 2; i++) {
    if (legs[i].provider === provider || (legs[i].provider as string | null | undefined)?.includes(provider as string))
      return i;
    for (const att of legs[i].attempts) {
      if (att.order?.provider === provider)
        return i;
    }
  }
  return legs[0].attempts.length <= legs[1].attempts.length ? 0 : 1;
}

function pickLegIndexForUnassigned<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(legs: WorkingLeg<O, L>[]): 0 | 1 {
  const homeN = legs[0].attempts.length;
  const awayN = legs[1].attempts.length;
  if (homeN && !awayN)
    return 1;
  if (!homeN && awayN)
    return 0;
  return homeN <= awayN ? 0 : 1;
}

/**
 * 主客队分栏：按 Home/Away；同侧拒单重下在同一栏内分段
 */
export function buildLegSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined, meta: { groupLabel?: unknown; linkType?: unknown } = {}): DiagnosticLeg<O, L>[] {
  const sortedOrders = [...(orders || [])].sort((a, b) => (a.createAt as number) - (b.createAt as number));
  const sortedLogs = [...(logs || [])].sort((a, b) => (a.createAt as number) - (b.createAt as number));
  const groupLabel = String(meta.groupLabel || "");
  const linkType = String(meta.linkType || "");
  const isArb
    = linkType === "套利"
      || groupLabel.includes("套利")
      || (sortedOrders.length > 1 && sortedOrders.every(o => Number(o.link) >= ARB_LINK_MIN));

  const legs = createSideLegs<O, L>();
  const attempts: PlacedAttempt<O, L>[] = sortedOrders.map(order => ({
    key: order.orderId,
    order,
    logs: [],
    logSegments: [],
    side: null,
  }));
  const attemptByOrderId = new Map(attempts.map(a => [a.order.orderId, a]));
  const orphanLogs: L[] = [];

  for (const log of sortedLogs) {
    const orderId = log.orderId || log.matchedOrderId ? String(log.orderId || log.matchedOrderId) : null;
    const attempt = orderId ? attemptByOrderId.get(orderId) : null;
    const isExactOrderId = Boolean(log.orderId && attempt);
    const providerCompatible = !log.provider
      || !attempt?.order?.provider
      || String(log.provider) === String(attempt.order.provider);
    if (attempt && (isExactOrderId || providerCompatible)) {
      attempt.logs.push(log);
    }
    else {
      orphanLogs.push(log);
    }
  }

  for (const att of attempts) {
    att.side = inferTargetFromLogs(att.logs, att.order?.provider);
    att.logs.sort((a, b) => (a.createAt as number) - (b.createAt as number));
  }

  const unassigned: PlacedAttempt<O, L>[] = [];
  for (const att of attempts) {
    if (att.side === "Home" || att.side === "Away") {
      const leg = legs[legIndexForSide(att.side)];
      leg.attempts.push(att);
      touchLegProvider(leg, att.order.provider);
    }
    else {
      unassigned.push(att);
    }
  }

  for (const att of unassigned) {
    const legIdx = pickLegIndexForUnassigned(legs);
    att.side = legs[legIdx].side;
    legs[legIdx].attempts.push(att);
    touchLegProvider(legs[legIdx], att.order.provider);
  }

  for (const leg of legs) {
    leg.attempts.sort((a, b) => ((a.order?.createAt as number) ?? 0) - ((b.order?.createAt as number) ?? 0));
  }

  // 未落库尝试先按「预检 → 下注」切段。只有同平台、同方向时才并回真实订单，
  // 避免 PM 失败尝试因时间接近被塞进 RAY 订单，进而把整笔订单放错主客队。
  for (const segment of buildLogSegments(orphanLogs)) {
    const segmentLogs = segment.logs || [];
    const provider = segment.provider || segmentLogs.find(l => l.provider)?.provider || null;
    const side = inferTargetFromLogs(segmentLogs, provider);
    const firstAt = Number(segmentLogs[0]?.createAt) || 0;
    const compatible = attempts
      .filter(att => att.order
        && provider
        && String(att.order.provider) === String(provider)
        && side
        && att.side === side)
      .sort((a, b) => {
        const da = Math.abs(firstAt - ((a.order?.createAt as number) || firstAt));
        const db = Math.abs(firstAt - ((b.order?.createAt as number) || firstAt));
        return da - db;
      });
    const nearest = compatible[0];
    const nearestDelta = nearest?.order
      ? Math.abs(firstAt - Number(nearest.order.createAt))
      : Number.POSITIVE_INFINITY;

    if (nearest && nearestDelta <= DEFAULT_LOG_PADDING_MS) {
      nearest.logs.push(...segmentLogs);
      nearest.logs.sort((a, b) => (a.createAt as number) - (b.createAt as number));
      continue;
    }

    const idx = side === "Home"
      ? 0
      : side === "Away"
        ? 1
        : resolveLegIndexByProvider(provider, legs);
    const orphanAttempt: WorkingAttempt<O, L> = {
      key: `orphan:${provider || "other"}:${segment.key}`,
      order: null,
      logs: [...segmentLogs],
      logSegments: [segment],
      side: legs[idx].side,
    };
    legs[idx].attempts.push(orphanAttempt);
    touchLegProvider(legs[idx], provider);
  }

  for (const leg of legs) {
    leg.attempts.sort((a, b) => {
      const at = (a.order?.createAt as number) ?? (a.logs[0]?.createAt as number) ?? 0;
      const bt = (b.order?.createAt as number) ?? (b.logs[0]?.createAt as number) ?? 0;
      return at - bt;
    });
    for (const att of leg.attempts) {
      if (!att.logSegments?.length)
        att.logSegments = buildLogSegments(att.logs);
    }
  }

  refreshLegLabels(legs);

  if (isArb) {
    return legs as DiagnosticLeg<O, L>[];
  }
  return legs.filter(leg => leg.attempts.some(a => a.order || a.logs.length > 0)) as DiagnosticLeg<O, L>[];
}
