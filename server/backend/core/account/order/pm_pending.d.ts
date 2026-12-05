/** Values retain their wire/storage forms until the existing merge rules read them. */
export interface PmPendingPreviousRow extends Record<string, unknown> {
  raw?: unknown;
  order_id?: unknown;
  provider?: unknown;
  Type?: unknown;
  status?: unknown;
  Status?: unknown;
  odds?: unknown;
}

export declare function preparePmPendingOrderSave(
  previous: PmPendingPreviousRow | null | undefined,
  incoming: Record<string, unknown>,
  playerId: unknown,
  provider: unknown,
): Record<string, unknown> | null;
