import type { PositionSellEvent, PositionEventFields, PositionEventsSaveOptions, PositionSellRowEvent } from "./position_events.js";

/**
 * 仓位减仓事件流水（审计 + 展示；Phase 0 起正式称「仓位」而非仅「买单附属」）。
 * 权威盈亏/份额/回款仍以仓位聚合字段为准；本数组按 sell id 幂等 upsert，缺省保留库内值。
 *
 * Canonical: raw.positionEvents.sells[]
 * 字段契约：id, at, shares, proceeds；可选 price, pnl, origin, status
 * Incoming 也可带 o.sells / o.positionEvents.sells（仅 upsert，空数组不清空）。
 */
import { Currency, getExchange } from "@changmen/shared/currency";

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
}

/** @param {unknown} ev */
export function normalizePositionSellEvent(ev: unknown): PositionSellEvent | null {
  if (!ev || typeof ev !== "object" || Array.isArray(ev))
    return null;
  const id = String((ev as Record<string, unknown>).id ?? (ev as Record<string, unknown>).orderId ?? "").trim();
  if (!id)
    return null;
  const at = Number((ev as Record<string, unknown>).at ?? (ev as Record<string, unknown>).createAt) || 0;
  const shares = Number((ev as Record<string, unknown>).shares);
  const proceeds = Number((ev as Record<string, unknown>).proceeds);
  const price = Number((ev as Record<string, unknown>).price);
  const pnl = Number((ev as Record<string, unknown>).pnl);
  const originRaw = String((ev as Record<string, unknown>).origin || "").toLowerCase();
  const origin = originRaw === "external" || originRaw === "changmen" ? originRaw : undefined;
  const status = (ev as Record<string, unknown>).status != null && String((ev as Record<string, unknown>).status).trim() ? String((ev as Record<string, unknown>).status) : undefined;
  /** @type {Record<string, unknown>} */
  const out: PositionSellEvent = {
    id,
    at,
    shares: Number.isFinite(shares) ? shares : 0,
    proceeds: Number.isFinite(proceeds) ? proceeds : 0,
  };
  if (Number.isFinite(price) && price > 0)
    out.price = price;
  if (Number.isFinite(pnl))
    out.pnl = pnl;
  if (origin)
    out.origin = origin;
  if (status)
    out.status = status;
  return out;
}

/** @param {object|undefined} raw */
export function readPositionSellEvents(raw: unknown): PositionSellEvent[] {
  const pe = asObj((raw as PositionEventFields | null | undefined)?.positionEvents);
  const fromPe = Array.isArray(pe.sells) ? pe.sells : [];
  const fromTop = Array.isArray((raw as PositionEventFields | null | undefined)?.sells) ? (raw as { sells: unknown[] }).sells : [];
  const list = fromPe.length ? fromPe : fromTop;
  const out: PositionSellEvent[] = [];
  const seen = new Set<string>();
  for (const ev of list) {
    const n = normalizePositionSellEvent(ev);
    if (!n)
      continue;
    const key = n.id.toLowerCase();
    if (seen.has(key))
      continue;
    seen.add(key);
    out.push(n);
  }
  return out.sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}

/**
 * 收集入参中「要 upsert 的」卖出事件（有 id 才算）。
 * 缺省 / 空数组 → 返回 []（调用方应保留 prev，不清空）。
 * @param {object} o
 * @param {object} merged
 */
export function collectIncomingPositionSellEvents(o: unknown, merged: unknown): PositionSellEvent[] {
  const bags: unknown[] = [];
  const pushBag = (obj: unknown) => {
    if (!obj || typeof obj !== "object")
      return;
    if (Object.prototype.hasOwnProperty.call(obj, "positionEvents")) {
      const pe = (obj as PositionEventFields).positionEvents;
      if (pe && typeof pe === "object" && Array.isArray((pe as PositionEventFields).sells))
        bags.push(...(pe as { sells: unknown[] }).sells);
    }
    if (Object.prototype.hasOwnProperty.call(obj, "sells") && Array.isArray((obj as PositionEventFields).sells))
      bags.push(...(obj as { sells: unknown[] }).sells);
  };
  pushBag(o);
  pushBag(merged);
  const out: PositionSellEvent[] = [];
  const seen = new Set<string>();
  for (const ev of bags) {
    const n = normalizePositionSellEvent(ev);
    if (!n)
      continue;
    const key = n.id.toLowerCase();
    if (seen.has(key))
      continue;
    seen.add(key);
    out.push(n);
  }
  return out;
}

/**
 * @param {object[]} prev
 * @param {object[]} incoming
 */
export function upsertPositionSellEvents(prev?: Iterable<unknown> | null, incoming?: Iterable<unknown> | null): PositionSellEvent[] {
  const byId = new Map<string, PositionSellEvent>();
  for (const ev of prev || []) {
    const n = normalizePositionSellEvent(ev);
    if (n)
      byId.set(n.id.toLowerCase(), n);
  }
  for (const ev of incoming || []) {
    const n = normalizePositionSellEvent(ev);
    if (!n)
      continue;
    const key = n.id.toLowerCase();
    const old = byId.get(key);
    byId.set(key, old ? { ...old, ...n, id: n.id } : n);
  }
  return [...byId.values()].sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
}

/**
 * 买单/仓位行：合并 positionEvents.sells；卖单行：剥掉以免污染。
 * @param {object} merged
 * @param {object} prevRaw
 * @param {object} o
 * @param {{ isSellRow?: boolean }} [opts]
 */
export function applyPositionEventsOnSave<T>(merged: T, prevRaw: unknown, o: unknown, opts: PositionEventsSaveOptions = {}): T {
  if (!merged || typeof merged !== "object")
    return merged;
  if (opts.isSellRow) {
    delete (merged as PositionEventFields).positionEvents;
    delete (merged as PositionEventFields).sells;
    return merged;
  }

  const prevSells = readPositionSellEvents(prevRaw);
  const incoming = collectIncomingPositionSellEvents(o, merged);
  const nextSells = incoming.length
    ? upsertPositionSellEvents(prevSells, incoming)
    : prevSells;

  if (nextSells.length) {
    (merged as PositionEventFields).positionEvents = {
      ...asObj((prevRaw as PositionEventFields | null | undefined)?.positionEvents),
      ...asObj((merged as PositionEventFields).positionEvents),
      sells: nextSells,
    };
  }
  else {
    // 无事件：勿留下 sync 误带的空壳盖掉语义；删掉空 positionEvents.sells
    if ((merged as PositionEventFields).positionEvents && typeof (merged as PositionEventFields).positionEvents === "object") {
      const pe: Record<string, unknown> = { ...(merged as PositionEventFields).positionEvents as Record<string, unknown> };
      delete pe.sells;
      if (Object.keys(pe).length)
        (merged as PositionEventFields).positionEvents = pe;
      else
        delete (merged as PositionEventFields).positionEvents;
    }
  }
  delete (merged as PositionEventFields).sells;
  return merged;
}

/**
 * 历史卖单 RDS 行 → 仓位事件 + 父买单 id（回填用）。
 * @param {{ order_id?: string, provider?: string, create_at?: number, bet_money?: number, raw?: object }} row
 * @returns {{ buyId: string, event: object } | null}
 */
export function sellDbRowToPositionEvent(row: unknown): PositionSellRowEvent | null {
  if (!row || typeof row !== "object")
    return null;
  const raw = asObj((row as Record<string, unknown>).raw);
  const id = String((row as Record<string, unknown>).order_id ?? "").trim();
  if (!id)
    return null;
  const provider = String((row as Record<string, unknown>).provider ?? "").trim();
  const at = Number((row as Record<string, unknown>).create_at) || 0;

  if (provider === "Polymarket" && String(raw.pmSide ?? "").toLowerCase() === "sell") {
    const buyId = String(raw.pmBuyOrderId ?? "").trim();
    if (!buyId)
      return null;
    const event = normalizePositionSellEvent({
      id,
      at,
      shares: raw.pmShares,
      price: raw.pmFillPrice,
      // [changmen 扩展] GTC 卖单 stake 是摊销成本，回填也必须取卖单现金。
      proceeds: raw.pmGtcExecutionId && Number.isFinite(Number((row as Record<string, unknown>).bet_money))
        ? Math.round(Number((row as Record<string, unknown>).bet_money) / getExchange(Currency.USDT) * 10000) / 10000 : raw.pmStakeUsdc,
      pnl: raw.pmRealizedPnlUsdc,
      origin: raw.pmOrigin === "external" ? "external" : "changmen",
    });
    return event ? { buyId, event } : null;
  }

  if (provider === "PredictFun" && String(raw.pfSide ?? "").toLowerCase() === "sell") {
    const buyId = String(raw.pfBuyOrderId ?? "").trim();
    if (!buyId)
      return null;
    const proceeds = Number((row as Record<string, unknown>).bet_money);
    const event = normalizePositionSellEvent({
      id,
      at,
      shares: raw.pfShares,
      price: raw.pfBookPrice,
      proceeds: Number.isFinite(proceeds) && proceeds >= 0 ? proceeds : 0,
      origin: "changmen",
      status: "closed",
    });
    return event ? { buyId, event } : null;
  }

  return null;
}
