import { createPolymarketBuilderHeaders } from "./relayer_sign_unified.js";
import { loadPolymarketBuilderCreds } from "./relayer_config.js";
import { resolvePolymarketBuilderCode } from "./builder_code.js";
import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";
import { amountToNumber, normalizeBuilderTrade, summarizeBuilderTrades } from "./builder_trade_projection.ts";
import { describeBuilderTradesFetchError, fetchBuilderTradesPage, fetchAllBuilderTrades } from "./builder_trade_reader.ts";
export { describeBuilderTradesFetchError, fetchBuilderTradesPage, fetchAllBuilderTrades } from "./builder_trade_reader.ts";
export { amountToNumber, normalizeBuilderTrade, summarizeBuilderTrades } from "./builder_trade_projection.ts";

const CLOB_HOST = String(process.env.POLYMARKET_CLOB_API || "https://clob.polymarket.com").replace(/\/+$/, "");
const NO_MORE_CURSOR = "LTE=";
