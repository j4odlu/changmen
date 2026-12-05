import type { GtcExecution } from "@changmen/shared/pm_gtc";

export interface GtcRecoveryFailure { ok: false; message: unknown }

import { gtcPmNeverSubmitted, gtcUnits } from "@changmen/shared/pm_gtc";

export function mayHaveFinancialOriginal(row: GtcExecution): boolean {
  const zeroComplete = row.terminal && row.complete && !row.error && row.open === "0" && gtcUnits(row.matched) === 0n
    && !Object.keys(row.fills).length && (!row.order || (gtcUnits(row.order.matched) === 0n && !row.order.tradeIds.length))
    && (row.submit === "rejected" || (row.submit === "accepted" && row.order && row.orderId));
  const pmMayExist = !gtcPmNeverSubmitted(row) && (row.pmAuthorized || row.orderId || !["prepared", "not_attempted"].includes(row.submit))
    || Number(row.financialOrder?.pmShares) > 0;
  return Boolean(pmMayExist && (row.orderId || row.plan.orderHash) && !zeroComplete)
    || Boolean(row.other.orderId && ["authorized", "accepted", "pending", "unknown", "filled"].includes(row.other.state));
}

export const failed: (error: unknown) => GtcRecoveryFailure = error => ({ ok: false, message: error instanceof Error ? error.message : "GTC 恢复读取失败" });
