export interface DisconnectionError { code?: unknown; message?: unknown }
export interface SessionQueryPool<T> {
  query(sql: unknown, values: unknown): Promise<T>;
  totalCount?: unknown;
  idleCount?: unknown;
  waitingCount?: unknown;
}

/** [changmen 扩展] 仅供明确幂等的会话读取/续活；绝不包裹下注、事务或普通订单写入。 */
export function isDisconnectedConnection(error: DisconnectionError | null | undefined): boolean {
  return ["ECONNRESET", "EPIPE", "ETIMEDOUT", "57P01", "57P02", "57P03", "08003", "08006"].includes(error?.code as string)
    || /^(?:Connection terminated(?: unexpectedly)?|Client has encountered a connection error and is not queryable)$/.test(String(error?.message));
}

export async function querySessionWithReconnect<T>(pool: SessionQueryPool<T>, sql: unknown, values: unknown, label: unknown): Promise<T> {
  try { return await pool.query(sql, values); }
  catch (error) {
    if (!isDisconnectedConnection(error as DisconnectionError)) throw error;
    // pg-pool.query 会以 release(error) 淘汰失效连接；下一次从池重新取连接。
    console.warn("[db] session connection retry", JSON.stringify({ at: new Date().toISOString(), label,
      code: (error as DisconnectionError).code || "CONNECTION_TERMINATED", message: (error as DisconnectionError).message,
      total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount }));
    return pool.query(sql, values);
  }
}
