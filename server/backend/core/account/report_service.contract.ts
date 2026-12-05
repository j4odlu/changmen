import type * as entry from "./report_service.js";
import * as implementation from "./monthly_report.ts";

const boundary: typeof entry = implementation;
const reverse: typeof implementation = boundary;
const read: (month?: unknown, userId?: unknown, userIds?: readonly unknown[] | null) => Promise<entry.MonthReport> = implementation.getMonthReport;
const result: Promise<entry.MonthReport> = implementation.getMonthReport("2026-06", undefined, Object.freeze(["u"]));
const row: entry.MonthReportRow = { Date: "total", Profit: 0, OrderCount: 0, BetMoney: 0, Rate: 0, Hacked: 0, RealProfit: 0, Deposit: 0, Withdraw: 0, Wallet: 0 };
const rawRequestMonth: unknown = 202606;
const rawBoundary: Promise<entry.MonthReport> = implementation.getMonthReport(rawRequestMonth);
// @ts-expect-error Team scope is an array, not a single user string.
implementation.getMonthReport("2026-06", undefined, "u");
// @ts-expect-error Report monetary fields have already been converted to numbers.
const rawMoney: string = row.Profit;
// @ts-expect-error Report reads remain asynchronous.
const synchronous: entry.MonthReport = implementation.getMonthReport("2026-06");
void [boundary, reverse, read, result, row, rawMoney, synchronous];
