/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool } from "./storage_query_port.d.ts";
import type { GtcExecution } from "@changmen/shared/pm_gtc";
import type { GtcLedgerRaw, GtcSellEvent } from "./gtc_cash_ledger.ts";
export interface GtcOrderInput extends Record<string, unknown> {
  order_id: string;
  raw: GtcLedgerRaw & { pmGtcExecutionId?: unknown; pmBuyOrderId?: unknown; pfBuyOrderId?: unknown };
}
interface StoredOrderRow extends GtcOrderInput { was_inserted?: unknown }
interface StoredExecutionRow extends Record<string, unknown> { record?: GtcExecution }
interface OriginalReference { owner: unknown; player: unknown; order: string; execution: unknown }

import { financialOrdersRelation } from "./rds/native_orders.js";
/** [changmen 扩展] GTC 原单专用保存。旧 FOK upsert SQL/事务独立保留。 */
import { _jsonb, getPgPool } from "./rds/common.js";
import { gtcSellRowEvent, mergeGtcSellEvents } from "./rds/orderModes/gtc/pm_gtc_ledger.js";
import { syncPmGtcSettledOrderFinancials } from "./rds/orderModes/gtc/pm_gtc_settlement.js";
import { readGtcResultIdentity } from "./rds/orderModes/gtc/pm_gtc_result_identity.js";

function ordersUpsertSql(): string {
  return `
  INSERT INTO orders (
    user_id, player_id, order_id, link, provider, match, bet, item,
    odds, bet_money, money, status, create_at, raw
  )
  SELECT * FROM unnest(
    $1::uuid[],
    $2::bigint[],
    $3::text[],
    $4::bigint[],
    $5::text[],
    $6::text[],
    $7::text[],
    $8::text[],
    $9::float8[],
    $10::float8[],
    $11::float8[],
    $12::text[],
    $13::bigint[],
    $14::jsonb[]
  ) AS t(
    user_id, player_id, order_id, link, provider, match, bet, item,
    odds, bet_money, money, status, create_at, raw
  )
  WHERE NOT EXISTS (SELECT 1 FROM ${financialOrdersRelation("canonical")}
    WHERE canonical.user_id=t.user_id AND canonical.order_id=t.order_id
      AND canonical.provider='Polymarket' AND t.provider='Polymarket'
      AND canonical.player_id<>t.player_id AND canonical.raw->>'pmGtcExecutionId' IS NOT NULL)
    AND (t.provider <> 'Polymarket' OR LOWER(COALESCE(t.raw->>'pmSide','')) = 'sell'
      OR EXISTS (SELECT 1 FROM ${financialOrdersRelation("canonical")} WHERE canonical.user_id=t.user_id
        AND canonical.player_id=t.player_id AND canonical.order_id=t.order_id
        AND canonical.raw->>'pmGtcExecutionId'=t.raw->>'pmGtcExecutionId'))
  ON CONFLICT (user_id, order_id, player_id) DO UPDATE SET
    link = CASE WHEN (orders.provider='Polymarket' AND LOWER(COALESCE(orders.raw->>'pmSide',''))<>'sell' AND orders.raw->>'pmGtcExecutionId' IS NOT NULL) THEN orders.link ELSE EXCLUDED.link END,
    provider = CASE WHEN (orders.provider='Polymarket' AND LOWER(COALESCE(orders.raw->>'pmSide',''))<>'sell' AND orders.raw->>'pmGtcExecutionId' IS NOT NULL) THEN orders.provider ELSE EXCLUDED.provider END,
    match = EXCLUDED.match,
    bet = EXCLUDED.bet,
    item = EXCLUDED.item,
    odds = CASE WHEN (orders.provider='Polymarket' AND LOWER(COALESCE(orders.raw->>'pmSide',''))<>'sell' AND orders.raw->>'pmGtcExecutionId' IS NOT NULL) THEN orders.odds ELSE EXCLUDED.odds END,
    bet_money = CASE WHEN (orders.provider='Polymarket' AND LOWER(COALESCE(orders.raw->>'pmSide',''))<>'sell' AND orders.raw->>'pmGtcExecutionId' IS NOT NULL) THEN orders.bet_money ELSE EXCLUDED.bet_money END,
    money = EXCLUDED.money,
    status = EXCLUDED.status,
    create_at = EXCLUDED.create_at,
    raw = CASE WHEN NOT (orders.provider='Polymarket' AND LOWER(COALESCE(orders.raw->>'pmSide',''))<>'sell' AND orders.raw->>'pmGtcExecutionId' IS NOT NULL) THEN EXCLUDED.raw ELSE
      (EXCLUDED.raw - 'pmRejectReason' - 'pmRejectMoneyFixedAt' - 'pmGtcOrderSnapshot')
      || CASE WHEN orders.raw ? 'pmGtcOrderSnapshot' THEN jsonb_build_object('pmGtcOrderSnapshot', orders.raw->'pmGtcOrderSnapshot') ELSE '{}'::jsonb END
      || jsonb_build_object(
        'pmGtcExecutionId', orders.raw->'pmGtcExecutionId', 'pmGtcRevision', orders.raw->'pmGtcRevision',
        'pmGtcBuyShares', orders.raw->'pmGtcBuyShares', 'pmGtcBuyCost', orders.raw->'pmGtcBuyCost',
        'betMoney', orders.bet_money,
        'pmFillPrice', orders.raw->'pmFillPrice', 'pmFeeUsdc', orders.raw->'pmFeeUsdc',
        'pmOrigin', 'changmen', 'pmSide', 'buy',
        'pmSettlement', CASE WHEN orders.raw->>'pmMatchResult' = 'split' AND EXCLUDED.raw->>'pmMatchResult' IS DISTINCT FROM 'split'
          THEN orders.raw->'pmSettlement'
          ELSE COALESCE(NULLIF(EXCLUDED.raw->'pmSettlement','null'::jsonb), orders.raw->'pmSettlement') END,
        'pmMatchResult', CASE WHEN lower(COALESCE(orders.raw->>'pmMatchResult','')) IN ('equal_split','split') THEN orders.raw->'pmMatchResult'
          WHEN lower(COALESCE(EXCLUDED.raw->>'pmMatchResult','')) IN ('win','lose','lost','equal_split','split') THEN EXCLUDED.raw->'pmMatchResult'
          ELSE COALESCE(NULLIF(orders.raw->'pmMatchResult','null'::jsonb), CASE WHEN lower(orders.status) IN ('win','lose','lost') THEN to_jsonb(orders.status) END) END,
        'pmSellState', CASE WHEN lower(COALESCE(orders.raw->>'pmMatchResult','')) IN ('equal_split','split') THEN orders.raw->'pmSellState'
          ELSE COALESCE(EXCLUDED.raw->'pmSellState', orders.raw->'pmSellState') END,
        'pmShares', (orders.raw->>'pmGtcBuyShares')::float8,
        'pmAttributedSellShares', greatest(COALESCE((orders.raw->>'pmAttributedSellShares')::float8,0),COALESCE((EXCLUDED.raw->>'pmAttributedSellShares')::float8,0)),
        'pmSellProceeds', greatest(COALESCE((orders.raw->>'pmSellProceeds')::float8,0),COALESCE((EXCLUDED.raw->>'pmSellProceeds')::float8,0)),
        'pmRealizedPnlUsdc', (CASE WHEN COALESCE((EXCLUDED.raw->>'pmAttributedSellShares')::float8,0)>=COALESCE((orders.raw->>'pmAttributedSellShares')::float8,0) THEN COALESCE((EXCLUDED.raw->>'pmRealizedPnlUsdc')::float8,(orders.raw->>'pmRealizedPnlUsdc')::float8,0) ELSE COALESCE((orders.raw->>'pmRealizedPnlUsdc')::float8,0) END),
        'pmStakeUsdc', greatest(0,COALESCE((orders.raw->>'pmGtcBuyCost')::float8,0)-greatest(COALESCE((orders.raw->>'pmSellProceeds')::float8,0),COALESCE((EXCLUDED.raw->>'pmSellProceeds')::float8,0))+(CASE WHEN COALESCE((EXCLUDED.raw->>'pmAttributedSellShares')::float8,0)>=COALESCE((orders.raw->>'pmAttributedSellShares')::float8,0) THEN COALESCE((EXCLUDED.raw->>'pmRealizedPnlUsdc')::float8,(orders.raw->>'pmRealizedPnlUsdc')::float8,0) ELSE COALESCE((orders.raw->>'pmRealizedPnlUsdc')::float8,0) END)))
      END
  RETURNING *, (xmax = 0) AS was_inserted
`;
}

function _orderRowToUpsertArrays(rows: readonly GtcOrderInput[]): unknown[][] {
  const userIds: string[] = [];
  const playerIds: number[] = [];
  const orderIds: string[] = [];
  const links: (number | null)[] = [];
  const providers: (string | null)[] = [];
  const matches: (string | null)[] = [];
  const bets: (string | null)[] = [];
  const items: (string | null)[] = [];
  const oddsList: number[] = [];
  const betMoneys: number[] = [];
  const moneys: number[] = [];
  const statuses: string[] = [];
  const createAts: number[] = [];
  const raws: unknown[] = [];
  for (const o of rows) {
    userIds.push(String(o.user_id));
    playerIds.push(Number(o.player_id));
    orderIds.push(String(o.order_id));
    links.push(o.link != null ? Number(o.link) : null);
    providers.push(o.provider != null ? String(o.provider) : null);
    matches.push(o.match != null ? String(o.match) : null);
    bets.push(o.bet != null ? String(o.bet) : null);
    items.push(o.item != null ? String(o.item) : null);
    oddsList.push(Number(o.odds) || 0);
    betMoneys.push(Number(o.bet_money) || 0);
    moneys.push(Number(o.money) || 0);
    statuses.push(String(o.status || "None"));
    createAts.push(Number(o.create_at));
    raws.push(JSON.parse(_jsonb(o.raw, {}) as string));
  }
  return [
    userIds,
    playerIds,
    orderIds,
    links,
    providers,
    matches,
    bets,
    items,
    oddsList,
    betMoneys,
    moneys,
    statuses,
    createAts,
    raws,
  ];
}

function _dedupeUpsertRows(rows: readonly GtcOrderInput[]): GtcOrderInput[] {
  const byKey = new Map<string, GtcOrderInput>();
  for (const row of rows) {
    const key = `${row.user_id}\0${row.player_id}\0${row.order_id}`;
    byKey.set(key, row);
  }
  return [...byKey.values()];
}

export async function _rdsUpsertOrders(pool: Pick<RdsPool, "connect">, rows: readonly GtcOrderInput[] | null | undefined): Promise<Record<string, unknown>[]> {
  if (!rows?.length)
    return [];
  const deduped = _dedupeUpsertRows(rows);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const originals = new Map<string, OriginalReference>();
    // 只有 GTC 分支查询执行记录；FOK 不增加查询或等待。
    for (const row of [...deduped].sort((a,b) => String(a.raw.pmGtcExecutionId).localeCompare(String(b.raw.pmGtcExecutionId)))) {
      if (await readGtcResultIdentity(client, row)) {
        const parent = String(row.raw.pmBuyOrderId ?? row.order_id).toLowerCase();
        originals.set(`${row.user_id}:${row.player_id}:${parent}`, { owner: row.user_id, player: row.player_id, order: parent, execution: row.raw.pmGtcExecutionId });
        continue;
      }
      const found = await client.query<StoredExecutionRow>("SELECT record FROM pm_gtc_executions WHERE id=$1 AND owner=$2 FOR SHARE", [row.raw.pmGtcExecutionId, row.user_id]);
      const execution = found.rows[0]?.record;
      const parentId = String(row.raw.pmBuyOrderId ?? row.raw.pfBuyOrderId ?? row.order_id).toLowerCase();
      const pm = execution && row.provider === "Polymarket" && Number(row.player_id) === Number(execution.plan.playerId)
        && [execution.orderId, execution.plan.orderHash].filter(Boolean).some(id => String(id).toLowerCase() === parentId);
      const other = execution && row.provider === execution.plan.otherProvider && Number(row.player_id) === Number(execution.plan.otherPlayerId)
        && execution.other.state !== "not_attempted"
        && (!execution.other.orderId || String(execution.other.orderId).toLowerCase() === parentId);
      if (!pm && !other)
        throw new Error("GTC 原单执行身份不一致");
      if (pm)
        originals.set(`${row.user_id}:${row.player_id}:${parentId}`, { owner: row.user_id, player: row.player_id, order: parentId, execution: row.raw.pmGtcExecutionId });
    }
    for (const original of [...originals.values()].sort((a,b) => a.order.localeCompare(b.order))) {
      const current = await client.query<StoredOrderRow>(`SELECT * FROM ${financialOrdersRelation()} WHERE user_id=$1 AND player_id=$2
        AND lower(order_id)=lower($3) AND raw->>'pmGtcExecutionId'=$4 FOR UPDATE`,
      [original.owner, original.player, original.order, original.execution]);
      const canonical = current.rows[0];
      const old = canonical?.raw;
      const related = deduped.filter(r => String(r.user_id)===String(original.owner) && Number(r.player_id)===Number(original.player));
      const sellEvents = related.filter(r => String(r.raw.pmBuyOrderId ?? "").toLowerCase()===original.order).map(gtcSellRowEvent).filter(Boolean) as GtcSellEvent[];
      let parent = related.find(r => r.order_id.toLowerCase()===original.order);
      if (!parent && sellEvents.length && canonical) {
        parent = { ...canonical, raw: { ...old } };
        deduped.push(parent);
      }
      for (const row of parent ? [parent] : []) {
        let events = mergeGtcSellEvents(old, row.raw);
        events = mergeGtcSellEvents({ positionEvents: events }, { positionEvents: { sells: sellEvents } });
        if (events) {
          row.raw.positionEvents = { ...old?.positionEvents, ...row.raw.positionEvents, ...events };
          const eventShares = events.sells.reduce((sum,e) => sum+Number(e.shares),0);
          const priorAttr = Math.max(Number(old?.pmAttributedSellShares)||0,Number(row.raw.pmAttributedSellShares)||0,eventShares);
          if (Math.abs(eventShares-priorAttr)<=0.0101) {
            row.raw.pmSellProceeds = events.sells.reduce((sum,e) => sum+Number(e.proceeds),0);
            row.raw.pmAttributedSellShares = priorAttr;
          }
        }
      }
    }
    const res = await client.query<StoredOrderRow>(ordersUpsertSql(), _orderRowToUpsertArrays(deduped));
    for (const original of originals.values())
      await syncPmGtcSettledOrderFinancials(client, original.owner, original.player, original.order, original.execution);
    await client.query("COMMIT");
    const inserted: Record<string, unknown>[] = [];
    for (const row of res.rows || []) {
      if (row?.was_inserted) {
        const { was_inserted: _wi, ...clean } = row;
        inserted.push(clean);
      }
    }
    return inserted;
  }
  catch (err) {
    await client.query("ROLLBACK");
    throw err;
  }
  finally {
    client.release();
  }
}

export async function upsertPmGtcOrders(rows: readonly Record<string, unknown>[] | null | undefined): Promise<boolean> {
  if (!rows?.length)
    return false;
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    return false;
  try {
    await _rdsUpsertOrders(pool, rows as readonly GtcOrderInput[]);
    return true;
  }
  catch (error) {
    console.warn("[rds] upsertPmGtcOrders:", (error as { message?: unknown }).message);
    return false;
  }
}
