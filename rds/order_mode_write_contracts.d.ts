// Existing ordinary and GTC order writers; transaction and SQL behavior remain in RDS.
declare module "@changmen/db" {
  export function upsertOrders(rows: readonly Record<string, unknown>[]): Promise<boolean>;
  export function upsertPmGtcOrders(rows: readonly Record<string, unknown>[]): Promise<boolean>;
}
