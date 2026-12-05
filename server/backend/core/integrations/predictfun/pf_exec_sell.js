/**
 * PredictFun 卖出执行：锁内门控 → 官网 SELL → closing → fee → closed + pending_credit
 */

import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import {
  changmenCodeFeeSavePatch,
  readChangmenCodeFeeRateBps,
  readChangmenCodeFeeShares,
  readChangmenCodeFeeUsdt,
} from "./pf_changmen_code_fee.js";
import { resolvePfChangmenSellFeeRateBps } from "./house_credentials.js";
import { roundUsdt } from "./pf_ledger.js";
import {
  evaluatePfBuyForSell,
  readPfPendingCreditUsdt,
} from "./pf_lifecycle.js";
import {
  applyPendingPfLedgerCredit,
  loadPfOrdersStrict,
  publishPfBalanceKnown,
  resolvePfBalance,
} from "./pf_player_account.js";
import {
  findPfOrderInList,
  rdsBetMoney,
  rdsOrderKey,
  rdsPfApiOrderId,
  rdsPfHash,
} from "./pf_order_row.js";
import {
  createAndSubmitHouseMarketSell,
  decimal18ToWei,
  isPredictFunOrderAccepted,
  weiToDecimal18,
} from "./pf_order_service.js";
import { fetchPredictMarket } from "./pf_api.js";
import { extractSellFill } from "./pf_fill.js";
import {
  netSellProceedsAfterChangmenFee,
  netSellProceedsAfterCollateralFee,
  resolvePfFeeSavePatch,
} from "./pf_fee.js";
import { assertPredictMarketTradable } from "./pf_market_guard.js";
import {
  settlementFromPredictOfficialStatus,
  waitForHouseOrderTerminal,
  awaitHouseOrderFee,
} from "./pf_orders.js";
import { pfSellItemLabel, resolvePfOrderLabels } from "./pf_order_labels.js";
import { upsertPfServerOrder } from "./pf_server_order.js";
import { executePfSellInLock } from "./pf_house_sell_execution.ts";
export { executePfSellInLock } from "./pf_house_sell_execution.ts";

/**
 * 锁内卖出（含 resume_credit / resume_closing）
 * @throws {Error}
 */
