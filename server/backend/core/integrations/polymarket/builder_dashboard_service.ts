import * as sb from "@changmen/db";
import { isAdminUser } from "../../auth/admin_auth.js";
import { resolveVisibleUserIds } from "../../auth/role_filter.js";
import { resolvePolymarketBuilderCode } from "./builder_code.js";
import { describeBuilderTradesFetchError, fetchAllBuilderTrades, summarizeBuilderTrades } from "./builder_trades.js";
import { collectPolymarketUserAddresses, parsePolymarketTokenConfig } from "./clob_l2.js";
import { isPolymarketRelayerConfigured, getPolymarketRelayerAuthMode } from "./relayer_config.js";
import { utcDayRange, utcWeekRange, utcMonthRange, parseRange } from "./builder_dashboard_ranges.ts";
import { buildPolymarketAddressUserIndex, buildPolymarketTradeUserIndex, resolveTradeUserName } from "./builder_trade_user_index.ts";
import { mapChangmenOrder } from "./builder_order_projection.ts";
import type { PermissionProfile } from "../../auth/admin_auth.js";
import type { PolymarketRelayerAuthMode } from "./relayer_config.js";
import type { BuilderDashboardRange, BuilderDashboardRangeBody } from "./builder_dashboard_ranges.ts";
import type { BuilderTradesResult } from "./builder_trade_reader.ts";
import type { BuilderTradeRow } from "./builder_trade_projection.ts";
import type { BuilderDashboardOrder } from "./builder_order_projection.ts";

export interface BuilderDashboardRequest extends BuilderDashboardRangeBody, Record<string, unknown> {
  maxPages?: unknown;
  maxTrades?: unknown;
  orderLimit?: unknown;
}

export interface BuilderDashboardResult {
  startMs: number;
  endMs: number;
  range: {
    kind: BuilderDashboardRange["kind"];
    timezone: "utc" | null;
    label: string;
    dateKey: string | null;
    monthKey: string | null;
    weekStartKey: string | null;
    weekEndKey: string | null;
    startIso: string;
    endIso: string;
  };
  builderCode: string;
  relayerConfigured: boolean;
  relayerAuthMode: PolymarketRelayerAuthMode | null;
  polymarket: Omit<BuilderTradesResult, "trades"> & {
    trades: (BuilderTradeRow & { makerUserName: string | undefined })[];
    fetchError: string;
  };
  changmen: {
    orders: BuilderDashboardOrder[];
    summary: unknown;
    analytics: unknown;
  };
}

export async function getPolymarketBuilderDashboard(body: BuilderDashboardRequest = {}, caller: PermissionProfile | null = null): Promise<BuilderDashboardResult> {
  const range = parseRange(body);
  const { startMs, endMs } = range;
  const afterSec = Math.floor(startMs / 1000);
  const beforeSec = Math.floor(endMs / 1000);
  const maxPages = Number(body.maxPages) || 5;
  const maxTrades = Number(body.maxTrades) || 5000;
  const orderLimit = Math.min(Math.max(Number(body.orderLimit) || 500, 1), 500);

  let userIds: string[] | undefined;
  const builderCode = resolvePolymarketBuilderCode();
  const needsTeamScope = Boolean(caller && !isAdminUser(caller) && caller.role === "leader" && (caller.teamId || caller.team_id));
  const [polyWrap, allProfiles, allTeams, pmPlayerRows] = await Promise.all([
    fetchAllBuilderTrades({ afterSec, beforeSec, maxPages, maxTrades })
      .then(result => ({ result, fetchError: "" }))
      .catch((err) => {
        const fetchError = describeBuilderTradesFetchError(err);
        console.warn("[poly-builder]", fetchError);
        return {
          result: {
            trades: [],
            summary: summarizeBuilderTrades([]),
            pagesFetched: 0,
            nextCursor: null,
            hasMore: false,
          },
          fetchError,
        };
      }),
    sb.fetchProfilesAdmin(),
    needsTeamScope ? sb.fetchTeams() : Promise.resolve([]),
    sb.fetchPolymarketPlayersForTradeLookup(),
  ]);
  const polyResult = polyWrap.result;

  if (caller && !isAdminUser(caller)) {
    const visibleIds = resolveVisibleUserIds(caller, allProfiles, allTeams);
    if (visibleIds)
      userIds = [...visibleIds];
  }

  const [changmenRows, changmenSummary, changmenAnalytics] = await Promise.all([
    sb.fetchPolymarketOrdersInRange(startMs, endMs, userIds, orderLimit),
    sb.fetchPolymarketOrderStatsInRange(startMs, endMs, userIds),
    sb.fetchPolymarketOrderAnalytics(startMs, endMs, userIds),
  ]);
  const changmenOrders = changmenRows.map(mapChangmenOrder);
  const tradeUserIndex = buildPolymarketTradeUserIndex({
    playerRows: pmPlayerRows,
    profiles: allProfiles,
  });
  const trades = polyResult.trades.map(t => ({
    ...t,
    makerUserName: resolveTradeUserName(t, tradeUserIndex),
  }));

  return {
    startMs,
    endMs,
    range: {
      kind: range.kind,
      timezone: range.timezone,
      label: range.label,
      dateKey: range.dateKey || null,
      monthKey: range.monthKey || null,
      weekStartKey: range.weekStartKey || null,
      weekEndKey: range.weekEndKey || null,
      startIso: new Date(startMs).toISOString(),
      endIso: new Date(endMs).toISOString(),
    },
    builderCode,
    relayerConfigured: isPolymarketRelayerConfigured(),
    relayerAuthMode: getPolymarketRelayerAuthMode(),
    polymarket: {
      ...polyResult,
      trades,
      summary: polyResult.summary,
      fetchError: polyWrap.fetchError || "",
    },
    changmen: {
      orders: changmenOrders,
      summary: changmenSummary,
      analytics: changmenAnalytics,
    },
  };
}
