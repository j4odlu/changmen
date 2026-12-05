import { saveRowsByExecution } from "./order_mode_save.ts";
import type { OrderModeSaveRow } from "./order_mode_save.ts";
import { upsertOrders, upsertPmGtcOrders } from "@changmen/db";

const rows: readonly OrderModeSaveRow[] = [{ provider: "Polymarket", raw: { pmGtcExecutionId: "execution", pmGtcBuyCost: 0 }, extra: 47 }];
const result: Promise<boolean> = saveRowsByExecution(rows);
const ordinary: Promise<boolean> = upsertOrders(rows);
const protectedBuy: Promise<boolean> = upsertPmGtcOrders(rows);
// @ts-expect-error save entry returns the writer Promise
const immediate: boolean = saveRowsByExecution([]);
// @ts-expect-error rows require the existing array filter interface
saveRowsByExecution(new Set(rows));
// @ts-expect-error return value remains boolean rather than a formatted order list
const formatted: Promise<{ list: unknown[] }> = saveRowsByExecution(rows);
void [result, ordinary, protectedBuy, immediate, formatted];
