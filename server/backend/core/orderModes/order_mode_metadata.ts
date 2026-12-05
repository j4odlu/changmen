export type OrderModeMetadata = Record<string, unknown>;

export interface StoredOrderModeMetadata {
  order_id?: unknown;
  provider?: unknown;
  raw?: unknown;
}

interface OrderModeMetadataInput extends OrderModeMetadata {
  [verifiedExecution]?: unknown;
}

/** [changmen 扩展] Mode is ordinary order metadata, not a coordinator read dependency. */
const verifiedExecution = Symbol("verified-order-execution");

/** Only the GTC endpoint may establish a new identity, after its ownership/anchor checks. */
export function verifyOrderExecution(order: object, id: unknown): void {
  Object.defineProperty(order, verifiedExecution, { value: String(id) });
}

/** Reuse the ordinary writer's existing strict read. No DB or execution-module calls. */
export function preserveOrderMode(raw: OrderModeMetadata, previous: OrderModeMetadata, incoming: OrderModeMetadataInput, existingById: ReadonlyMap<unknown, StoredOrderModeMetadata>): void {
  const parentId = String(incoming.pmBuyOrderId ?? incoming.PmBuyOrderId ?? incoming.pfBuyOrderId ?? incoming.PfBuyOrderId ?? "").toLowerCase();
  const parent = parentId && [...existingById.values()].find(row => String(row.order_id).toLowerCase() === parentId
    && (!raw.provider || row.provider === raw.provider));
  const identity = previous.pmGtcExecutionId || (parent as { raw?: OrderModeMetadata | null } | undefined)?.raw?.pmGtcExecutionId || incoming[verifiedExecution];
  if (!identity) {
    // JSON input cannot relabel an ordinary order or invent canonical GTC costs.
    for (const key of ["pmGtcExecutionId", "pmGtcRevision", "pmGtcBuyShares", "pmGtcBuyCost", "pmGtcOrderSnapshot", "pmGtcResultRevision", "pmGtcConfirmedFills"])
      delete raw[key];
    return;
  }
  raw.pmGtcExecutionId = String(identity);
  for (const key of ["pmGtcRevision", "pmGtcBuyShares", "pmGtcBuyCost", "pmGtcOrderSnapshot", "pmGtcResultRevision", "pmGtcConfirmedFills"]) {
    if (previous[key] != null)
      raw[key] = previous[key];
    else
      delete raw[key];
  }
}
