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
import { getPolymarketBuilderDashboard } from "./builder_dashboard_service.ts";
export { getPolymarketBuilderDashboard } from "./builder_dashboard_service.ts";
export { buildPolymarketAddressUserIndex, buildPolymarketTradeUserIndex } from "./builder_trade_user_index.ts";
export { utcDayRange, utcWeekRange, utcMonthRange } from "./builder_dashboard_ranges.ts";

const DAY_MS = 86400000;
