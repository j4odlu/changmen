import { parseRange, utcDayRange, utcWeekRange, utcMonthRange } from "./builder_dashboard_ranges.ts";
import type { BuilderDashboardRange } from "./builder_dashboard_ranges.ts";

const day = utcDayRange("2026-09-12");
const week = utcWeekRange(null);
const month = utcMonthRange({ toString: () => "2026-09" });
const result: BuilderDashboardRange = parseRange({ all: "yes", startMs: "0", endMs: false, period: 47 });
const dayKey: string = day.dateKey;
const weekStartKey: string = week.weekStartKey;
const monthKey: string = month.monthKey;
const startMs: number = result.startMs;
const utc: "utc" = day.timezone;
const maybeUtc: "utc" | null = result.timezone;
// @ts-expect-error generic ranges retain optional date metadata
const alwaysDate: string = result.dateKey;
// @ts-expect-error custom and all ranges retain null timezone
const alwaysUtc: "utc" = result.timezone;
// @ts-expect-error date range functions are synchronous
const pending: Promise<BuilderDashboardRange> = utcDayRange();
// @ts-expect-error timestamps are numbers
const textStart: string = month.startMs;
// @ts-expect-error null request objects are not silently defaulted
parseRange(null);
void [day, week, month, result, dayKey, weekStartKey, monthKey, startMs, utc, maybeUtc, alwaysDate, alwaysUtc, pending, textStart];
