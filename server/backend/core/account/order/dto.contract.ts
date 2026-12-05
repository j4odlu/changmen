import type * as entry from "./dto.js";
import * as native from "./order_projection.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const row: entry.OrderReadRow = Object.freeze({ order_id: "order", provider: "Polymarket", raw: Object.freeze({ pmShares: "5", pmSettlement: { unverified: true } }), money: "7" });
const full: entry.OrderProjection = native.rowToOrder(row);
const client: entry.ClientOrderProjection = native.toClientOrder(row);
const scrubbed: entry.ClientOrderProjection = native.scrubClientOrder(full);
const hold: number | undefined = native.resolvePfHoldSharesFromRaw(row.raw);
const link: number = native.resolveStoredLink(null, null, "1000");
const shares: number | undefined = full.PmShares;
const side: "buy" | "sell" | undefined = full.PfSide;
const parsed: number = native.parseNum("7");
// @ts-expect-error Base money preserves storage values without numeric conversion.
const money: number = full.Money;
// @ts-expect-error Client projection excludes the internal PF fill cost.
const internalCost = client.PfFillCostUsdt;
// @ts-expect-error Client projection excludes internal fee rates.
const internalRate = client.PfFeeRateBps;
// @ts-expect-error Unknown input scrub results remain unknown.
const arbitrary: entry.ClientOrderProjection = native.scrubClientOrder(null);
// @ts-expect-error Row fields are read directly; there is no null-row guard.
native.rowToOrder(null);
// @ts-expect-error Display lifecycle retains its literal union.
const invalidSide: "house" = full.PmSide;
void [boundary, reverse, full, client, scrubbed, hold, link, shares, side, parsed, money, internalCost, internalRate, arbitrary, invalidSide];
