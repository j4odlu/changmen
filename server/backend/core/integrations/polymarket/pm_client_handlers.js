/**
 * Polymarket 语义 Pm_* 处理器（VPS 直连 CLOB）
 */
import { normalizeAccountMultiplyField } from "@changmen/shared/account_multiply";
import { pmSubmitRejectionFromHttp } from "@changmen/shared/pm_submit_response";
import { clobClockInfo, prepareClobClock } from "./clob_clock.js";
import * as accountStore from "../../account/account_store.js";
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import { enrichPmAccountFromPlatformDefaults } from "./account_defaults.js";
import * as dbStore from "../../db/store.js";
import store from "../../esport-api/store.js";
import { fetchPolymarketCollateralBalance } from "./balance.js";
import { isAllowedPolymarketUrl, executePolymarketHttpRequest, pickPolymarketPolyHeaders, PM_SUBMIT_ORDER_POST_TIMEOUT_MS } from "./clob_proxy.js";
import { fetchPolymarketTradesSince, fetchPolymarketTradesById } from "./clob_l2.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";
import { resolveOwnedPmAccount, syncAccountRowInKv } from "./pm_account_context.ts";
import { handlePmHttpRequest, handlePmGetBook } from "./pm_http_handlers.ts";
import { handleRefreshPmBalance } from "./pm_balance_refresh.ts";
import { handlePmGetTrades, handlePmGetOrder, handlePmGetOpenOrders } from "./pm_read_handlers.ts";
import { handlePmHeartbeat, handlePmCancelOrder } from "./pm_order_control.ts";
import { handlePmPrepareSubmit, handlePmSubmitOrder } from "./pm_order_submission.ts";
export { handlePmPrepareSubmit, handlePmSubmitOrder } from "./pm_order_submission.ts";
export { handlePmHeartbeat, handlePmCancelOrder } from "./pm_order_control.ts";
export { handlePmGetTrades, handlePmGetOrder, handlePmGetOpenOrders } from "./pm_read_handlers.ts";
export { handleRefreshPmBalance } from "./pm_balance_refresh.ts";
export { handlePmHttpRequest, handlePmGetBook } from "./pm_http_handlers.ts";

const DEFAULT_CLOB = "https://clob.polymarket.com";
const ORDER_PATH = "/order";
const TRADES_PATH = "/data/trades";
const ORDER_PATH_PREFIX = "/data/order/";
const HEARTBEAT_PATH = "/v1/heartbeats";
const OPEN_ORDERS_PATH = "/data/orders";





/** [changmen 扩展] Pm_HttpRequest：VPS 直连 Gamma/CLOB，不经 http-relay */


/** [changmen 扩展] Pm_RefreshBalance：VPS 直连 CLOB，不经 http-relay */


/** Pm_SubmitOrder */




/** Pm_GetTrades — after 时间窗，或 id=tradeID（官方 resolveTransactionsHashes） */


/** Pm_GetOrder */


/** Pm_Heartbeat — 维持 GTC open 订单 */


/** Pm_GetOpenOrders — 用户 open orders（可选 asset_id 过滤） */


/** Pm_CancelOrder — DELETE /order { orderID } */


/** Pm_GetBook — 公开盘口，无 L2 */
