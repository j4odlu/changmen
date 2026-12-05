import type * as entry from "./polymarket_order_settlement.js";
import * as native from "./polymarket_settlement_policy.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const input: entry.PolymarketSettlementSaveInput = {
  prevRow: { money: "397", bet_money: "268", status: "win" },
  prevRaw: Object.freeze({ pmMatchResult: "win", pmShares: "100" }),
  incoming: Object.freeze({ pmSide: "buy", pmSettlement: { unverified: true } }),
  raw: Object.freeze({ extra: "retained" }), money: 0, betMoney: 268,
};
const result: entry.PolymarketSettlementSaveResult = native.mergePolymarketSettlementForSave(input);
const money: number = result.money;
const bet: number = result.bet_money;
const raw: Record<string, unknown> = result.raw;
native.mergePolymarketSettlementForSave({ ...input, prevRow: null });
// @ts-expect-error The save boundary already supplies parsed CNY money.
native.mergePolymarketSettlementForSave({ ...input, money: "0" });
// @ts-expect-error Parsed CNY cost is distinct from raw wire fields.
native.mergePolymarketSettlementForSave({ ...input, betMoney: null });
// @ts-expect-error Raw snapshots have not been converted at the result boundary.
const shares: number = result.raw.pmShares;
// @ts-expect-error Storage amounts retain numeric types.
const stringMoney: string = result.money;
// @ts-expect-error The previous raw snapshot is required by the existing save policy.
native.mergePolymarketSettlementForSave({ ...input, prevRaw: null });
void [boundary, reverse, result, money, bet, raw, shares, stringMoney];
