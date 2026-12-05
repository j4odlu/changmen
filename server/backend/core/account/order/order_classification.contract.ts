import type * as kindEntry from "./kinds.js";
import * as kinds from "./order_classification.ts";
import type * as valueEntry from "./order_values.js";
import * as values from "./order_field_values.ts";

const kindBoundary: typeof kindEntry = kinds;
const kindReverse: typeof kinds = kindBoundary;
const valueBoundary: typeof valueEntry = values;
const valueReverse: typeof values = valueBoundary;
const row = Object.freeze({ provider: "Polymarket", raw: { pmSide: "sell", pmBuyOrderId: "parent" }, extra: 7 });
const raw: Record<string, unknown> = kinds.orderRaw(row);
const linked: boolean = kinds.isPredictionSellRawRow(row);
const buyId: string = kinds.predictionSellBuyIdFromRaw(row);
const sell: kindEntry.PredictionSellMeta = kinds.predictionSellMetaFromSave(null, null, "OB");
const number: number = values.parseNum("7", NaN);
const defaulted: number = values.parseNum(undefined, undefined);
const fallback = Object.freeze({ sentinel: true });
const preserved: number | typeof fallback = values.parseNum("invalid", fallback);
const nullable: number | null = values.parseNum("invalid", null);
const result: valueEntry.PmMatchResult | undefined = values.normalizePmMatchResult("WIN");
// @ts-expect-error Raw fields have not been converted at the extraction boundary.
const rawSide: string = raw.pmSide;
// @ts-expect-error Sell classification returns a boolean.
const textSell: string = kinds.isPredictionSellForCount(row);
// @ts-expect-error Nonnumeric fallback values remain possible in the result.
const lostFallback: number = values.parseNum("invalid", fallback);
// @ts-expect-error Unknown outcomes remain undefined.
const alwaysSettled: valueEntry.PmMatchResult = values.normalizePmMatchResult("unknown");
// @ts-expect-error Settlement results retain the existing literal union.
const draw: valueEntry.PmMatchResult = "draw";
void [kindBoundary, kindReverse, valueBoundary, valueReverse, raw, linked, buyId, sell, number, defaulted, preserved, nullable, result, rawSide, textSell, lostFallback, alwaysSettled, draw];
