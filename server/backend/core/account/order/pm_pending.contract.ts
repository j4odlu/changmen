import type * as entry from "./pm_pending.js";
import * as native from "./pm_pending_policy.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const previous: entry.PmPendingPreviousRow = Object.freeze({ provider: "Polymarket", status: "Pending", raw: Object.freeze({ pmShares: "2", pmSubmission: { unverified: true } }), odds: "2.5" });
const incoming = Object.freeze({ orderId: "order", status: "none", pmShares: "2", extra: "retained" });
const result: Record<string, unknown> | null = native.preparePmPendingOrderSave(previous, incoming, "317", "Polymarket");
native.preparePmPendingOrderSave(null, incoming, 317, "Polymarket");
native.preparePmPendingOrderSave(undefined, incoming, null, null);
// @ts-expect-error Existing policies may reject the update with null.
const alwaysSaved: Record<string, unknown> = native.preparePmPendingOrderSave(previous, incoming, 317, "Polymarket");
if (result) {
  // @ts-expect-error Raw monetary fields have not been normalized at this boundary.
  const money: number = result.money;
  // @ts-expect-error A submission field may still be absent or unvalidated on a passthrough update.
  const submission: { orderId: string } = result.pmSubmission;
  void [money, submission];
}
// @ts-expect-error PM incoming saves require a record for field access and merging.
native.preparePmPendingOrderSave(previous, null, 317, "Polymarket");
// @ts-expect-error This merge is synchronous.
const promise: Promise<unknown> = native.preparePmPendingOrderSave(previous, incoming, 317, "Polymarket");
void [boundary, reverse, result, alwaysSaved, promise];
