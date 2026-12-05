import { parseBetLogData, matchChangmenBetFromLogs, betLogMatchesOrder, betLogWindowForOrders, type BetLogOrder, type BetLogRow } from "./order_changmen_bet.js";
const order: BetLogOrder = { provider: "PB", create_at: "1792680000123", bet_money: "60" };
const rows: readonly BetLogRow[] = [{ title: "[PB] 下注 => true", data: "{}", create_at: 1792680000123 }];
const matched: boolean = matchChangmenBetFromLogs(order, rows, { beforeMs: "1000" });
const parsed: unknown = parseBetLogData(rows[0]?.data);
const window: { fromMs: number; toMs: number } | null = betLogWindowForOrders([order]);
void [matched, parsed, window, betLogMatchesOrder(null, null)];
// @ts-expect-error parsing does not guarantee an object payload
const payload: object = parseBetLogData("false");
// @ts-expect-error attribution returns a boolean
const result: string = matchChangmenBetFromLogs(order, rows);
// @ts-expect-error the log collection must be an array
matchChangmenBetFromLogs(order, {});
// @ts-expect-error the options object cannot be null
betLogWindowForOrders([order], null);
void [payload, result];
