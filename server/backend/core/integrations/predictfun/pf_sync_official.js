/**
 * Official PF order status -> RDS (reject refund / fill / late fee).
 * Persist via upsertPfServerOrder (server-only; not Client_SaveOrder).
 */

import * as accountStore from "../../account/account_store.js";
import {
  changmenCodeFeeSavePatch,
  readChangmenCodeFeeRateBps,
  readChangmenCodeFeeShares,
  readChangmenCodeFeeUsdt,
} from "./pf_changmen_code_fee.js";
import { resolvePfChangmenBuyFeeRateBps, resolvePfChangmenSellFeeRateBps } from "./house_credentials.js";
import { roundUsdt } from "./pf_ledger.js";
import { readPfLedgerState, isPfUserSignedOrder, readInternalPfSellState, pfUserSignedSavePatch } from "./pf_lifecycle.js";
import {
  applyPendingPfLedgerCredit,
  loadPfOrdersStrict,
  publishPfBalanceKnown,
} from "./pf_player_account.js";
import {
  rdsAlreadyRefunded,
  rdsBetMoney,
  rdsOrderKey,
  rdsOrderStatus,
  rdsPfApiOrderId,
  rdsPfHash,
  rdsToMapInput,
} from "./pf_order_row.js";
import { extractBuyFillCostUsdt, extractBuyFillShares, extractBuyNotionalUsdt, extractSellFill } from "./pf_fill.js";
import {
  applyChangmenBuyFeeToHoldShares,
  netSellProceedsAfterChangmenFee,
  netSellProceedsAfterCollateralFee,
  resolvePfFeeSavePatch,
} from "./pf_fee.js";
import {
  fetchHousePredictOrderResolved,
  fetchPredictOrderByHash,
  hasWalletFeeSignal,
  isOpenChangmenOrderStatus,
  mapPredictOrderToVenueOrder,
  settlementFromPredictOfficialStatus,
} from "./pf_orders.js";
import { withHouseOrderLock } from "./pf_order_service.js";
import { upsertPfServerOrder } from "./pf_server_order.js";
import { syncOfficialOrderToRds } from "./pf_official_order_sync.ts";
export { syncOfficialOrderToRds } from "./pf_official_order_sync.ts";

/**
 * Sync official status into RDS; refund stake when rejected while open.
 * @returns {{ venueOrder: object, refunded: boolean, settlement: string }}
 */


export {lookupOfficialOrder} from "./pf_official_order_lookup.ts";
