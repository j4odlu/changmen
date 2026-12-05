/**
 * PredictFun 会员余额 / 订单列表 / pending_credit 入账（账本侧，无官网 IO）
 */

import * as accountStore from "../../account/account_store.js";
import { rowToOrder } from "../../account/order_store.js";
import * as sb from "@changmen/db";
import store from "../../esport-api/store.js";
import {
  readChangmenCodeFeeRateBps,
  readChangmenCodeFeeShares,
  readChangmenCodeFeeUsdt,
} from "./pf_changmen_code_fee.js";
import { roundUsdt, summarizePfOrders } from "./pf_ledger.js";
import { readPfLedgerState, readPfPendingCreditUsdt } from "./pf_lifecycle.js";
import { rdsOrderKey } from "./pf_order_row.js";
import { withHouseOrderLock } from "./pf_order_service.js";
import { toUserPfBalanceInfo } from "./pf_user_dto.js";
import { mapPfOrderRows } from "./pf_player_order_projection.ts";
import { syncAccountRowInKv, resolvePfBalance } from "./pf_account_balance_cache.ts";
import { loadPfOrders, loadPfOrdersStrict } from "./pf_player_order_reads.ts";
import { publishPfBalance, publishPfBalanceKnown } from "./pf_balance_publication.ts";
import { applyPendingPfLedgerCredit, retryPendingPfLedgerCredits } from "./pf_pending_credit.ts";
export { applyPendingPfLedgerCredit, retryPendingPfLedgerCredits } from "./pf_pending_credit.ts";
export { publishPfBalance, publishPfBalanceKnown } from "./pf_balance_publication.ts";
export { loadPfOrders, loadPfOrdersStrict } from "./pf_player_order_reads.ts";
export { syncAccountRowInKv, resolvePfBalance } from "./pf_account_balance_cache.ts";

/** 避免与 account_service 循环依赖：就地写 ACCOUNT 缓存行 */


/**
 * 读取余额；若历史误写在 credit 且 total_balance=0，一次性迁到 total_balance 并清零 credit
 */


/** lenient：RDS 失败→[]（仅展示/统计） */


/**
 * [P0-4 D5] strict：RDS 失败抛错，勿当「无订单」跳过结算/入账。
 */


/** @deprecated 用户路径勿用绝对值 SET；仅遗留兼容 */


/** DB 余额已由 debit/credit 更新时，只同步 ACCOUNT 缓存与统计 */


/** 终态已写但入账失败：RDS 同事务 credit + 标 credited */
