/**
 * PredictFun 市场结算：RESOLVED → win/lose + pending_credit 入账
 */

import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import { roundUsdt } from "./pf_ledger.js";
import { isPfSellBlockedForSettle, isPfUserSignedOrder } from "./pf_lifecycle.js";
import {
  applyPendingPfLedgerCredit,
  loadPfOrdersStrict,
  publishPfBalanceKnown,
  resolvePfBalance,
  retryPendingPfLedgerCredits,
} from "./pf_player_account.js";
import {
  rdsBetMoney,
  rdsOrderKey,
  rdsOrderStatus,
  rdsToMapInput,
} from "./pf_order_row.js";
import { withHouseOrderLock } from "./pf_order_service.js";
import { fetchPredictMarket } from "./pf_api.js";
import { computePfSettlement, resolvePfMarketOutcome } from "./pf_settle.js";
import { mapPredictOrderToVenueOrder } from "./pf_orders.js";
import { upsertPfServerOrder } from "./pf_server_order.js";
import { settleResolvedPfOrdersForPlayer } from "./pf_market_order_settlement.ts";
export { settleResolvedPfOrdersForPlayer } from "./pf_market_order_settlement.ts";

/**
 * @returns {Promise<{ settled: number, wins: number, losses: number, balanceDelta: number }>}
 */
