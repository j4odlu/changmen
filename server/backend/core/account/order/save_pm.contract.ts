import type * as entry from "./save_pm.js";
import * as native from "./polymarket_save_policy.ts";
import type { PolymarketSettlementSaveResult } from "./polymarket_order_settlement.js";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const previous: entry.PolymarketPreviousSaveRow = { order_id: "order", status: "None", money: "7", bet_money: "8" };
const raw = Object.freeze({ pmSide: "buy", pmShares: "5", pmSubmission: { unverified: true } });
const incoming = Object.freeze({ orderId: "order", pmSide: "buy", pmFeeUsdc: 0 });
const result: PolymarketSettlementSaveResult = native.mergePolymarketProviderSave(previous, raw, incoming, "changmen", {}, 0, 0);
const money: number = result.money;
const cost: number = result.bet_money;
native.mergePolymarketProviderSave(null, raw, incoming, undefined, {}, 0, 0);
// @ts-expect-error Raw merge results have not normalized all wire fields.
const shares: number = result.raw.pmShares;
// @ts-expect-error Save amounts have already been parsed at the caller boundary.
native.mergePolymarketProviderSave(previous, raw, incoming, "changmen", {}, "0", 0);
// @ts-expect-error Previous raw fields are read directly without a null guard.
native.mergePolymarketProviderSave(previous, null, incoming, "changmen", {}, 0, 0);
// @ts-expect-error Incoming fields are read directly without a null guard.
native.mergePolymarketProviderSave(previous, raw, null, "changmen", {}, 0, 0);
// @ts-expect-error PM merge returns synchronously.
const promise: Promise<unknown> = native.mergePolymarketProviderSave(previous, raw, incoming, "changmen", {}, 0, 0);
void [boundary, reverse, result, money, cost, shares, promise];
