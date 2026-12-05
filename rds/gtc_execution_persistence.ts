/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool } from "./storage_query_port.d.ts";
import type { GtcExecution, GtcPlan, GtcCommand } from "@changmen/shared/pm_gtc";
interface StoredExecutionRow extends Record<string, unknown> { record: GtcExecution }
export interface CreateGtcExecutionInput { id: string; owner: string; walletKey: string; maker: string; plan: GtcPlan }

import { applyGtcCommand, createGtcExecution } from "@changmen/shared/pm_gtc";
/** [changmen 扩展] GTC V1 持久化/一次性授权；不参与原 FOK 存储路径。 */
import { getPgPool } from "./rds/common.js";
import { financialOrdersRelation } from "./rds/native_orders.js";
import { resolveGtcFinancialOrder } from "./rds/orderModes/gtc/pm_gtc_financial.js";
import { gtcOrderSnapshot } from "./rds/orderModes/gtc/pm_gtc_order_snapshot.js";
import { syncPmGtcSettledOrderFinancials } from "./rds/orderModes/gtc/pm_gtc_settlement.js";

let schema: ReturnType<RdsPool["query"]> | undefined;
async function poolReady(): Promise<RdsPool> {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("GTC 需要可用的 RDS 持久化，不能降级为 FOK");
  schema ??= pool.query(`CREATE TABLE IF NOT EXISTS pm_gtc_executions (
    id uuid PRIMARY KEY, owner uuid NOT NULL, wallet_key text NOT NULL,
    active boolean NOT NULL DEFAULT true, record jsonb NOT NULL, updated_at bigint NOT NULL);
    CREATE INDEX IF NOT EXISTS pm_gtc_wallet_active ON pm_gtc_executions(wallet_key) WHERE active;
    CREATE INDEX IF NOT EXISTS pm_gtc_owner ON pm_gtc_executions(owner)`)
    .catch((error) => { schema = undefined; throw error; });
  await schema; return pool;
}
async function readRecords(sql: string, params: unknown[]): Promise<GtcExecution[]> {
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("GTC 需要可用的 RDS 持久化");
  try { return (await pool.query<StoredExecutionRow>(sql, params)).rows.map(r => r.record); }
  catch (error) {
    // 首次使用前没有执行表，读取返回空；只有创建/写入才初始化表。
    if ((error as { code?: unknown }).code === "42P01" && /"pm_gtc_executions"/.test((error as { message: string }).message))
      return [];
    throw error;
  }
}
export async function listPmGtc(owner: unknown, betRowId?: unknown, knownRevisions?: unknown): Promise<GtcExecution[]> {
  // [changmen 扩展] 新套利只恢复本盘口的用户计次规则；不扫描/修订无关旧单。
  if (betRowId != null) {
    if (!Number.isSafeInteger(betRowId) || (betRowId as number) <= 0)
      throw new Error("GTC 盘口 ID 无效");
    return readRecords("SELECT record FROM pm_gtc_executions WHERE owner=$1 AND record->'plan'->>'betRowId'=$2 ORDER BY updated_at DESC", [owner, String(betRowId)]);
  }
  // [changmen 扩展] 已成交的双腿会释放执行窗口，RAY 仍可能待结；恢复不能被最近 500 条历史截断。
  return readRecords(`SELECT record FROM pm_gtc_executions e WHERE owner=$1 AND (
    active OR id IN (SELECT id FROM pm_gtc_executions WHERE owner=$1 ORDER BY updated_at DESC LIMIT 500)
    OR EXISTS (SELECT 1 FROM ${financialOrdersRelation("o")} WHERE o.user_id=$1 AND o.provider='RAY'
      AND o.player_id::text=e.record->'plan'->>'otherPlayerId'
      AND LOWER(o.order_id)=LOWER(e.record->'other'->>'orderId')
      AND LOWER(o.status) IN ('none','pending'))
  ) ${knownRevisions ? "AND COALESCE(record->>'revision','0') IS DISTINCT FROM ($2::jsonb->>id::text)" : ""}
  ORDER BY updated_at DESC`, knownRevisions ? [owner, knownRevisions] : [owner]);
}
/** [changmen 扩展] 保存/核对只读取本批原单，旧单全量恢复与元数据修复不参与。 */
export async function listPmGtcByIds(owner: unknown, ids: unknown): Promise<GtcExecution[]> {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== "string" || !id))
    throw new Error("GTC 执行身份无效");
  if (!ids.length)
    return [];
  return readRecords("SELECT record FROM pm_gtc_executions WHERE owner=$1 AND id::text=ANY($2::text[])", [owner, [...new Set(ids)]]);
}
export async function createPmGtc({ id, owner, walletKey, maker, plan }: CreateGtcExecutionInput): Promise<GtcExecution> {
  const pool = await poolReady(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // [changmen 扩展] 同执行 ID 创建幂等；不同原单不占用整个钱包执行权。
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [id]);
    const existing = await client.query<StoredExecutionRow>("SELECT record FROM pm_gtc_executions WHERE id=$1", [id]);
    if (existing.rows.length) {
      const row = existing.rows[0].record;
      if (row.owner !== owner || row.walletKey !== walletKey || JSON.stringify(row.plan) !== JSON.stringify(plan))
        throw new Error("GTC 执行身份冲突");
      await client.query("COMMIT"); return row;
    }
    const row = createGtcExecution(id, owner, walletKey, maker, plan, Date.now());
    await client.query("INSERT INTO pm_gtc_executions(id,owner,wallet_key,record,updated_at) VALUES($1,$2,$3,$4,$5)", [id, owner, walletKey, row, Date.now()]);
    await client.query("COMMIT"); return row;
  }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
export async function mutatePmGtc(owner: unknown, id: string, revision: unknown, command: GtcCommand): Promise<GtcExecution> {
  const pool = await poolReady(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // [changmen 扩展] 只串行化同一执行，原单之间独立核对及授权。
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [id]);
    const result = await client.query<StoredExecutionRow>("SELECT record FROM pm_gtc_executions WHERE id=$1 AND owner=$2 FOR UPDATE", [id, owner]);
    if (!result.rows.length)
      throw new Error("GTC 记录不存在或无权操作");
    const old = result.rows[0].record;
    if (old.revision !== revision)
      throw new Error("GTC 记录已更新，请重新读取；禁止重放提交授权");
    const row = applyGtcCommand(old, command, Date.now());
    const financial = resolveGtcFinancialOrder(row, command.financialOrder);
    if (financial)
      row.financialOrder = financial;
    else
      delete row.financialOrder;
    await client.query("UPDATE pm_gtc_executions SET record=$3,active=$4,updated_at=$5 WHERE id=$1 AND owner=$2", [id, owner, row, !row.released, Date.now()]);
    if (row.other.orderId) {
      // Counterpart venues retain their own ledger. Tag only the exact original.
      await client.query(`UPDATE ${financialOrdersRelation()} SET link=$5, raw=raw || jsonb_build_object('pmGtcExecutionId',$6::text)
        WHERE user_id=$1 AND player_id=$2 AND provider=$3 AND LOWER(order_id)=LOWER($4)
          AND (NULLIF(raw->>'pmGtcExecutionId','') IS NULL OR raw->>'pmGtcExecutionId'=$6)`, [owner, row.plan.otherPlayerId, row.plan.otherProvider, row.other.orderId, row.plan.linkId, id]);
    }
    // 接受零成交只建执行记录，真实买单有完整成交/费用事实后才进入财务订单表。
    if (financial && (financial.pmShares > 0 || Object.values(row.fills).some(fill => fill.status === "FAILED"))) {
      const shares = financial.pmShares; const cost = financial.pmStakeUsdc;
      const snapshot = gtcOrderSnapshot(row);
      const raw = { pmGtcExecutionId: id, pmGtcRevision: row.revision, pmTokenId: row.plan.tokenId, pmConditionId: row.plan.conditionId, pmSide: "buy", pmOrigin: "changmen", pmShares: shares, pmFillPrice: financial.pmFillPrice, pmStakeUsdc: cost, pmFeeUsdc: financial.pmFeeUsdc, pmGtcBuyShares: shares, pmGtcBuyCost: cost, betMoney: financial.betMoney, ...(snapshot ? { pmGtcOrderSnapshot: snapshot } : {}) };
      // 保留人工卖出/赛果等已有字段；历史买入量与剩余净持仓分开。
      await client.query(`INSERT INTO orders(user_id,player_id,order_id,link,provider,match,bet,item,odds,bet_money,money,status,create_at,raw)
        VALUES($1,$2,$3,$4,'Polymarket',$5,$6,$7,$8,$9,0,'None',$10,$11)
        ON CONFLICT(user_id,order_id,player_id) DO UPDATE SET
        odds=EXCLUDED.odds,
        bet_money=EXCLUDED.bet_money,
        raw=COALESCE(orders.raw,'{}'::jsonb) || EXCLUDED.raw || jsonb_build_object(
          'pmShares', $12::float8,
          'pmStakeUsdc', CASE WHEN $12::float8>0 THEN greatest(0,$13-COALESCE((orders.raw->>'pmSellProceeds')::float8,0)+COALESCE((orders.raw->>'pmRealizedPnlUsdc')::float8,0)) ELSE 0 END)`, [owner, row.plan.playerId, row.orderId, row.plan.linkId, row.plan.match, row.plan.bet, row.plan.item, financial.odds, financial.betMoney, row.createdAt, raw, shares, cost]);
      await syncPmGtcSettledOrderFinancials(client, owner, row.plan.playerId, row.orderId, id);
    }
    await client.query("COMMIT"); return row;
  }
  catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
