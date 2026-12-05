// Types for the existing persisted order-mode page reader; SQL and pagination stay in RDS.
declare module "@changmen/db" {
  export interface OrderModeReadAnchor {
    player_id: number;
    provider: unknown;
    order_id: string;
    executionId?: unknown;
  }
  export function fetchOrdersByExecutionPage(
    date: unknown, owner: unknown, mode: unknown, anchors: readonly OrderModeReadAnchor[],
    pageIndex?: unknown, pageSize?: unknown,
  ): Promise<{ rows: Record<string, unknown>[]; total: unknown }>;
}
