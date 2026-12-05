/**
 * 用户自签卖出：浏览器已签 MARKET FOK → 中继 POST /v1/orders → 等终态 → 关买单。
 * 不代签、不入 total_balance（链上 USDT 为真源）。
 */

import { roundUsdt } from "./pf_ledger.js";
import { evaluatePfBuyForSell, isPfUserSignedOrder } from "./pf_lifecycle.js";
import {
  loadPfOrdersStrict,
} from "./pf_player_account.js";
import {
  findPfOrderInList,
  rdsBetMoney,
  rdsOrderKey,
  rdsPfApiOrderId,
  rdsPfHash,
} from "./pf_order_row.js";
import {
  decimal18ToWei,
  isPredictFunOrderAccepted,
  weiToDecimal18,
  withHouseOrderLock,
} from "./pf_order_service.js";
import { predictFunPost } from "./pf_api.js";
import { extractSellFill } from "./pf_fill.js";
import {
  settlementFromPredictOfficialStatus,
  waitForPredictOrderTerminal,
} from "./pf_orders.js";
import { pfSellItemLabel, resolvePfOrderLabels } from "./pf_order_labels.js";
import { upsertPfServerOrder } from "./pf_server_order.js";
import { executePfUserSignedSell } from "./pf_user_sell_execution.ts";
export { executePfUserSignedSell } from "./pf_user_sell_execution.ts";

/**
 * @param {{
 *   playerId: number,
 *   userId: string,
 *   buyOrderId: string,
 *   jwt: string,
 *   createOrderBody?: object,
 *   orderHash?: string,
 *   bookPrice?: number,
 *   bookOdds?: number,
 *   proceedsUsdt?: number,
 * }} params
 */
