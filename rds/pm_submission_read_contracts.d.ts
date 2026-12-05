// Types for the existing read-only PM submission facade methods.
// Runtime filtering, owner scope and strict-query behavior remain in RDS.
declare module "@changmen/db" {
  export function fetchOrdersByPlayerOrderIdsStrict(playerId: unknown, userId: unknown, orderIds: readonly unknown[]): Promise<Record<string, unknown>[]>;
  export function fetchPmSubmissionLogs(userId: unknown, orderId: unknown): Promise<{title?: unknown; data?: unknown}[]>;
}
