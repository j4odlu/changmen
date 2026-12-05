import { validateGtcConfirmedResult, saveClientGtcOrders } from "./results.js";
import { saveGtcOrders } from "./orders.js";
import type { GtcSaveResult, GtcValidatedResult } from "./gtc_result_writer.ts";
import type { GtcFinancialOrder } from "@changmen/shared/pm_gtc_order";

declare const untrusted: unknown;
const validated: GtcValidatedResult = validateGtcConfirmedResult(untrusted, "owner");
const financial: GtcFinancialOrder = validated.financial;
const raw: unknown = validated.acceptedOrder;
const legacy: Promise<GtcSaveResult> = saveGtcOrders({ playerId: "1", orders: "[]", origins: null }, "owner");
const client: Promise<GtcSaveResult> = saveClientGtcOrders({ playerId: 1, orders: "[]", origins: "[]" }, "owner");
// @ts-expect-error raw optional fields are not silently normalized into accepted-order objects
const shares: string = validated.acceptedOrder.shares;
// @ts-expect-error input decoding and identity checks read object body fields
saveClientGtcOrders(null, "owner");
const result = await client;
if (result.ok) {
  const info: true = result.info;
  void info;
} else {
  const message: unknown = result.msg;
  // @ts-expect-error the original catch retains raw error.message values from JS callers
  const text: string = result.msg;
  void [message, text];
}
void [validated, financial, raw, legacy, client, shares];
