import type { GtcExecution } from "@changmen/shared/pm_gtc";
import type { GtcMonitorOrder } from "./gtc_order_reader.ts";
import type { GtcRecoveryFailure } from "./gtc_recovery_policy.ts";

export interface GtcRecoveryInput {
  discover?: unknown; recoverDiscovered?: unknown; knownRevisions?: unknown;
  knownOrders?: unknown; monitorIds?: unknown; skipMonitorIds?: unknown;
}
export type GtcRecoveryIds = Array<string | undefined>;
export interface GtcRecoveryExecutionSuccess { ok: true; rows: GtcExecution[] }
export type GtcRecoveryOrdersSection = ({ ok: true; rows: GtcMonitorOrder[] } | GtcRecoveryFailure)
  & { ids: GtcRecoveryIds; unchangedIds: GtcRecoveryIds };
export interface GtcRecoveryResult {
  executions: GtcRecoveryExecutionSuccess | GtcRecoveryFailure | null;
  orders: GtcRecoveryOrdersSection[];
}

/** [changmen 扩展] 只读恢复聚合：两张表、两个读取分区，任何分区失败不抹掉另一分区结果。 */
import { listPmGtc } from "@changmen/db";
import { gtcPmNeverSubmitted, gtcUnits } from "@changmen/shared/pm_gtc";
import { GTC_RECOVERY_KNOWN_LIMIT, gtcRecoveryFinancialKey } from "@changmen/shared/pm_gtc_recovery";
import { getGtcMonitorOrders } from "./orders.js";
import { decode, boolean, identities, dictionary } from "./gtc_recovery_inputs.ts";
import { mayHaveFinancialOriginal, failed } from "./gtc_recovery_policy.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function recoverPmGtc(body: GtcRecoveryInput, owner: unknown): Promise<GtcRecoveryResult> {
  if (!owner)
    throw new Error("请先登录");
  // 所有输入在读取前校验；认证归属始终来自 HTTP 会话。
  const discover = boolean(body.discover, true);
  const recoverDiscovered = boolean(body.recoverDiscovered, true);
  const known = dictionary(body.knownRevisions, value => Number.isSafeInteger(value) && (value as number) >= 0);
  const knownOrders = dictionary(body.knownOrders, value => typeof value === "string" && value.length <= 200000);
  const requested = identities(body.monitorIds, 1000);
  const skipped = new Set(identities(body.skipMonitorIds, GTC_RECOVERY_KNOWN_LIMIT));
  const readOrders = async (ids: GtcRecoveryIds, records?: readonly GtcExecution[] | null): Promise<GtcRecoveryOrdersSection> => {
    try {
      const rows = await getGtcMonitorOrders({ ids }, owner, records);
      const unchangedIds = ids.filter(id => knownOrders[id as string] === gtcRecoveryFinancialKey(rows.filter(row => row.PmGtcExecutionId === id) as Parameters<typeof gtcRecoveryFinancialKey>[0]));
      const unchanged = new Set(unchangedIds);
      return { ok: true, ids, unchangedIds, rows: rows.filter(row => !unchanged.has(row.PmGtcExecutionId)) };
    }
    catch (error) { return { ...failed(error), ids, unchangedIds: [] }; }
  };
  const executionsTask = discover
    ? listPmGtc(owner, undefined, known).then((rows): GtcRecoveryExecutionSuccess => {
        if (rows.some(row => row.owner !== owner || !uuid.test(row.id)))
          throw new Error("GTC 恢复执行归属无效");
        return { ok: true, rows };
      }).catch(failed)
    : Promise.resolve(null);
  // 已知原单财务读取先发起，执行分区失败仍可以成功恢复财务。
  const ordersTask = requested.length ? readOrders(requested) : Promise.resolve(null);
  const [executions, requestedOrders] = await Promise.all([executionsTask, ordersTask]);
  const orders: GtcRecoveryOrdersSection[] = requestedOrders ? [requestedOrders] : [];
  if (recoverDiscovered && executions?.ok) {
    const requestedSet = new Set(requested);
    const records: GtcExecution[] = [];
    for (const row of executions.rows) {
      if (requestedSet.has(row.id) || skipped.has(row.id))
        continue;
      try {
        if (mayHaveFinancialOriginal(row))
          records.push(row);
      }
      catch (error) { orders.push({ ...failed(error), ids: [row.id], unchangedIds: [] }); }
    }
    for (let offset = 0; offset < records.length; offset += 1000) {
      const batch = records.slice(offset, offset + 1000);
      orders.push(await readOrders(batch.map(row => row.id), batch));
    }
  }
  return { executions, orders };
}
