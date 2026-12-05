import { getPolymarketBuilderDashboard } from "./builder_dashboard_service.ts";
import type { BuilderDashboardRequest, BuilderDashboardResult } from "./builder_dashboard_service.ts";
import * as db from "@changmen/db";

const request: BuilderDashboardRequest = { date: "2026-09-12", maxPages: "1.5", orderLimit: null, unusedLegacyKey: true };
const pending: Promise<BuilderDashboardResult> = getPolymarketBuilderDashboard(request, { id: 47, role: "leader", team_id: "team" });
getPolymarketBuilderDashboard({} as Record<string, unknown>, null);
async function inspect(): Promise<void> {
  const result = await pending;
  const start: number = result.startMs;
  const timezone: "utc" | null = result.range.timezone;
  const dateKey: string | null = result.range.dateKey;
  const shares: number = result.polymarket.trades[0]!.sizeShares;
  const user: string | undefined = result.polymarket.trades[0]!.makerUserName;
  const summary: unknown = result.changmen.summary;
  // @ts-expect-error opaque RDS summary needs narrowing
  const count: number = result.changmen.summary.count;
  // @ts-expect-error normalized trade amount is numeric
  const textShares: string = result.polymarket.trades[0]!.sizeShares;
  // @ts-expect-error all/custom ranges keep nullable metadata
  const alwaysDate: string = result.range.dateKey;
  void [start, timezone, dateKey, shares, user, summary, count, textShares, alwaysDate];
}
const rows: Promise<Record<string, unknown>[]> = db.fetchPolymarketOrdersInRange(0, 1, [], 1.5);
const opaqueStats: Promise<unknown> = db.fetchPolymarketOrderStatsInRange(0, 1, undefined);
// @ts-expect-error service remains asynchronous
const synchronous: BuilderDashboardResult = getPolymarketBuilderDashboard();
// @ts-expect-error null body is not newly defaulted
getPolymarketBuilderDashboard(null);
// @ts-expect-error DB range arguments remain numeric
db.fetchPolymarketOrdersInRange("0", 1);
void [pending, inspect, rows, opaqueStats, synchronous];
