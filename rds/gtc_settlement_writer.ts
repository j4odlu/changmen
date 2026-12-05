import type { GtcLedgerOrder } from "./gtc_cash_ledger.ts";
export interface GtcSettlementRow extends GtcLedgerOrder { id?: unknown; money?: unknown }
export interface GtcSettlementQueryPort { query(sql: string, params: unknown[]): Promise<{ rows: GtcSettlementRow[] }> }

import { financialOrdersRelation } from "./rds/native_orders.js";
import { gtcOrderLedger } from "./rds/orderModes/gtc/pm_gtc_ledger.js";

/** [changmen 扩展] 同事务校准本原单；卖出与余仓结算按现金事实幂等计算。 */
export async function syncPmGtcSettledOrderFinancials(client: GtcSettlementQueryPort, owner: unknown, playerId: unknown, orderId: unknown, executionId: unknown): Promise<GtcSettlementRow[]> {
  const selected = await client.query(`SELECT id,bet_money,money,status,raw FROM ${financialOrdersRelation()}
    WHERE user_id=$1 AND player_id=$2 AND lower(order_id)=lower($3) AND provider='Polymarket'
      AND raw->>'pmGtcExecutionId'=$4 AND lower(COALESCE(raw->>'pmSide','buy'))<>'sell' FOR UPDATE`,
  [owner, playerId, orderId, executionId]);
  const updated: GtcSettlementRow[] = [];
  for (const row of selected.rows) {
    const ledger = gtcOrderLedger(row);
    if (!ledger || (Number(row.money) === ledger.money && JSON.stringify(row.raw) === JSON.stringify(ledger.raw)
      && (!ledger.status || String(row.status).toLowerCase() === ledger.status))) continue;
    const result = await client.query(`UPDATE ${financialOrdersRelation()} SET money=$3,raw=$4,status=COALESCE($5,status)
      WHERE id=$1 AND user_id=$2 RETURNING id,order_id,bet_money,money`, [row.id, owner, ledger.money, ledger.raw,
      ledger.status ? ledger.status === "win" ? "Win" : ledger.status === "lose" ? "Lose" : "Return" : null]);
    updated.push(...result.rows);
  }
  return updated;
}
