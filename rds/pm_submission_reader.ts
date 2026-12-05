/// <reference path="./storage_pool_port.d.ts" />
import type { RdsPool, RdsQueryPort } from "./storage_query_port.d.ts";
export interface PmSubmissionLogRow extends Record<string, unknown> { title?: unknown; data?: unknown }

import { getPgPool } from "./rds/common.js";

/** 原始提交日志只在所属用户内检索；不返回给客户端。 */
export async function fetchPmSubmissionLogs(userId: unknown, orderId: string): Promise<PmSubmissionLogRow[]> {
  if (!userId || !/^0x[0-9a-f]{64}$/i.test(orderId))
    return [];
  const pool = (getPgPool as () => RdsPool | null)();
  if (!pool)
    throw new Error("数据库不可用，无法恢复原单金额");
  const { rows } = await pool.query<PmSubmissionLogRow>(
    `SELECT title, data FROM user_logs
     WHERE user_id = $1 AND title LIKE '[Polymarket]%下注 =>%'
       AND data LIKE $2 ORDER BY create_at DESC LIMIT 21`,
    [userId, `%${orderId}%`],
  );
  return rows;
}
