import * as entry from './pf_orders.js';
import * as native from './pf_order_projection.ts';
const boundary: Pick<typeof entry, "hasWalletFeeSignal" | "mapPredictOfficialStatusToVenue" | "settlementFromPredictOfficialStatus" | "isPredictOfficialTerminal" | "extractPredictOrderHash" | "extractPredictOrderId" | "mapPredictOrderToVenueOrder" | "isOpenChangmenOrderStatus"> = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const projected: entry.PfProjectedVenueOrder = native.mapPredictOrderToVenueOrder(raw,{odds:raw,pfFeeUsdt:raw});
const status: entry.PfOfficialVenueStatus = native.mapPredictOfficialStatusToVenue(raw);
const settlement: entry.PfOrderSettlement = native.settlementFromPredictOfficialStatus(raw);
const query: Promise<unknown> = entry.fetchPredictOrderByHash(raw, raw);
// @ts-expect-error Upstream query payloads have no validated schema.
const assumed: Promise<{status: string}> = entry.fetchPredictOrderByHash(raw, raw);
// @ts-expect-error The presentation mapping is synchronous.
const asynchronous: Promise<entry.PfProjectedVenueOrder> = native.mapPredictOrderToVenueOrder(raw);
// @ts-expect-error Fee labels remain constrained to official values.
const invalidFee: entry.PfProjectedVenueOrder['pfFeeType'] = 'shares';
void [boundary,reverse,projected,status,settlement,query,assumed,asynchronous,invalidFee];
