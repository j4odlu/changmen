/**
 * Predict.fun 语义 API（浏览器自签 + VPS 中继）
 *
 * 与旧 house 路径同一套官网协议：JWT 鉴权 + 已签 MARKET 单。
 * 差别只有钥匙在谁手里：
 *   - 旧：VPS 持 house Privy → 服务端自签 JWT / 代签下单 / 自查 GetOrder
 *   - 现：浏览器持用户 Privy → 客户端签单并带 jwt；VPS 只 POST/GET 中继，不碰钥、不碰 total_balance
 *
 * Pf_CheckBet：预检已在浏览器；本接口仅提示升级。
 */

import { assertPlayerOwnedByUser, isPredictFunPlayerRow } from "../../account/player_ownership.js";
import { PF_MEMBERSHIP_REMOVED_MSG } from "../../account/admin_pf.js";
import {
  loadPfOrdersStrict,
  publishPfBalanceKnown,
  resolvePfBalance,
  retryPendingPfLedgerCredits,
} from "./pf_player_account.js";
import {
  findPfOrderInList,
  rdsOrderKey,
  rdsOrderStatus,
  rdsPfHash,
  rdsToMapInput,
} from "./pf_order_row.js";
import { syncOfficialOrderToRds, lookupOfficialOrder } from "./pf_sync_official.js";
import { settleResolvedPfOrdersForPlayer } from "./pf_exec_settle.js";
import { mapPredictOrderToVenueOrder } from "./pf_orders.js";
import {
  listPfStuckOrdersForPlayer,
} from "./pf_recover_stuck.js";
import {
  toUserPfGetOrderInfo,
  toUserPfVenueOrders,
} from "./pf_user_dto.js";
import { predictFunPost } from "./pf_api.js";
import { isPredictFunOrderAccepted } from "./pf_order_service.js";
import { upsertPfServerOrder } from "./pf_server_order.js";
import { resolvePfOrderLabels } from "./pf_order_labels.js";
import { roundUsdt } from "./pf_ledger.js";
import { executePfUserSignedSell } from "./pf_exec_user_sell.js";
import { isPfSellClosing } from "./pf_lifecycle.js";
import {
  assertSignedOrderMatchesPredictAccount,
  loadPfPlayerPredictAccount,
} from "./pf_account_bind.js";
import { parseEsportJsonField, requirePlayerId } from "./pf_request_fields.ts";
import { assertPfPlayer, alignPfOrderWithOfficial } from "./pf_client_order_helpers.ts";
import { handlePfCheckBet, handlePfHouseRedeemResolved, handlePfRecoverStuckOrders } from "./pf_client_compatibility.ts";
import { handlePfGetOrder } from "./pf_client_get_order.ts";
import { handlePfGetOrders } from "./pf_client_get_orders.ts";
import { handlePfRefreshBalance, handlePfSettleOpenOrders } from "./pf_client_balance.ts";
import { handlePfSubmitSell } from "./pf_client_submit_sell.ts";
import { handlePfSubmitOrder } from "./pf_client_submit_order.ts";
export { handlePfSubmitOrder } from "./pf_client_submit_order.ts";
export { handlePfSubmitSell } from "./pf_client_submit_sell.ts";
export { handlePfRefreshBalance, handlePfSettleOpenOrders } from "./pf_client_balance.ts";
export { handlePfGetOrders } from "./pf_client_get_orders.ts";
export { handlePfGetOrder } from "./pf_client_get_order.ts";
export { handlePfCheckBet, handlePfHouseRedeemResolved, handlePfRecoverStuckOrders } from "./pf_client_compatibility.ts";
export { parseEsportJsonField } from "./pf_request_fields.ts";

export { settleResolvedPfOrdersForPlayer };

/**
 * esport form-urlencoded 会把嵌套对象 JSON.stringify 成字符串（见 toEsportPostBody）。
 * 与 PM parseBodyField 同语义：字符串则 parse，已是对象则原样。
 */






/**
 * 单笔对齐：closing 则 resume 关卖；否则 jwt? REST Get-by-hash :（仅历史 house 行）house 查。
 * @returns {{ venueOrder: object, refunded: boolean, settlement: string, found: boolean }}
 */


/**
 * Pf_RefreshBalance — 用户刷新余额的主路径：
 * 1) VPS 扫官网赛果 / 卡住卖单
 * 2) 写 RDS
 * 3) 回 balance（+ 战绩统计）
 * 不依赖管理端拉单，也不做 VPS 后台定时扫。
 */


/** Pf_CheckBet — 预检已迁浏览器（checkPredictFunUserBuy）；保留 stub 提示 */


/**
 * Pf_SubmitOrder — 浏览器已签 MARKET FOK 中继。
 * body.mode === "userSigned"：jwt + createOrderBody → POST /v1/orders；不代签、不扣 total_balance。
 * 其它 mode：会员中转已下线。
 */


/** Pf_SettleOpenOrders — 主动结算已 RESOLVED 市场的未结单 */


/** Pf_GetOrder — 对齐本人 RDS 订单后返回 changmen 处理结果（不含官网原文） */


/**
 * Pf_GetOrders — 对本玩家 RDS 订单逐条按 hash 对齐官方状态
 * 官方列表 filter 仅 OPEN/FILLED，故未结单须逐条 Get-by-hash。
 */


/**
 * Pf_SubmitSell — 浏览器已签 MARKET FOK 卖出中继。
 * body.mode === "userSigned"：jwt + createOrderBody（或 resume_closing 仅 jwt）。
 */




/**
 * Pf_RecoverStuckOrders — 列出或补偿 pending_credit / closing
 * body: { playerId, dryRun?: boolean }
 */
