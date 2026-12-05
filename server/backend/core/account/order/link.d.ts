/** Stored values retain their original types until the existing link rules read them. */
export interface OrderLinkRow {
  order_id?: unknown;
  user_id?: unknown;
  provider?: unknown;
  raw?: unknown;
  link?: unknown;
  create_at?: unknown;
}

export interface OrderSiblingOptions {
  userId?: unknown;
  userIds?: unknown;
}

export declare function alignRawPredictionSellLinksToBuys(rows?: readonly OrderLinkRow[] | null): OrderLinkRow[];
export declare function mergePredictionBuySellSiblings(dayRows?: readonly OrderLinkRow[] | null, opts?: OrderSiblingOptions): Promise<OrderLinkRow[]>;
export declare function enrichOrdersBelongingToDate(dayRows: readonly OrderLinkRow[] | null | undefined, dateKey: unknown, opts?: OrderSiblingOptions): Promise<OrderLinkRow[]>;
export declare function findOrderRowById<T>(byOrderId: ReadonlyMap<unknown, T>, orderId: unknown): T | undefined;
export declare function resolveSaveOrderLink(
  o: Record<string, unknown>, prevRaw: unknown, orderId: unknown, createAt: unknown,
  linkByOrderId: ReadonlyMap<unknown, unknown>,
  existingByOrderId: ReadonlyMap<unknown, OrderLinkRow | null | undefined>,
  assignedInBatch: ReadonlyMap<unknown, unknown>, provider: unknown,
): number;
