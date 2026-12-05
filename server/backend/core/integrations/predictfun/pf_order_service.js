/**
 * Predict.fun house MARKET FOK 下单（VPS 持钥签名）
 * BUY / SELL 均走运营主号；changmen 用户账号仅归属。
 * @see https://dev.predict.fun/how-to-create-or-cancel-orders-679306m0
 */

import { truncateOddsTo3 } from "@changmen/shared/odds_format";

import { fetchPredictFunHouseJwt } from "./pf_auth.js";
import { fetchPredictMarket, fetchPredictOrderbook, predictFunPost } from "./pf_api.js";
import { ensureHouseApprovals } from "./pf_house_approvals.js";
import { ensureHouseWalletEventsStarted } from "./pf_wallet_events.js";
import {
  bestAskFromPredictBook,
  bestBidFromPredictBook,
  executableBuyBook,
  executableSellBook,
  filterAsksByMaxPrice,
  filterBidsByMinPrice,
  assertPredictFokBuyDepth,
} from "./pf_orderbook.js";
import { assertPredictMarketTradable } from "./pf_market_guard.js";
import {
  resolvePredictFunApiBase,
  resolvePredictFunHouseCredentials,
  resolvePfHouseMaxStakeUsdt,
} from "./house_credentials.js";
import { roundUsdt } from "./pf_ledger.js";
import { isValidPredictClobPrice, weiToDecimal18, decimal18ToWei, isPredictFunOrderAccepted, estimatePfSharesWei } from "./pf_order_calculations.ts";
import { parseUsdtToWei, resolvePredictChainId, executableBuyCacheKey } from "./pf_order_preparation.ts";
import { REUSE_BOOK_MAX_AGE_MS, _resetExecutableBuyCacheForTests, warmPfHouseSession, resolveExecutableBuy } from "./pf_buy_preflight.ts";
import { withHouseOrderLock } from "./pf_house_order_lock.ts";
import { _resetHouseSignerCacheForTests, prepareHouseSigner } from "./pf_house_order_signer.ts";
import { DEFAULT_SLIPPAGE_BPS, estimateHouseMarketBuyMakerUsdt } from "./pf_house_buy_estimation.ts";
import { createAndSubmitHouseMarketSell } from "./pf_house_sell_submission.ts";
import { createAndSubmitHouseMarketBuy } from "./pf_house_buy_submission.ts";
export { createAndSubmitHouseMarketBuy } from "./pf_house_buy_submission.ts";
export { createAndSubmitHouseMarketSell } from "./pf_house_sell_submission.ts";
export { estimateHouseMarketBuyMakerUsdt } from "./pf_house_buy_estimation.ts";
export { _resetHouseSignerCacheForTests, prepareHouseSigner } from "./pf_house_order_signer.ts";
export { withHouseOrderLock } from "./pf_house_order_lock.ts";
export { REUSE_BOOK_MAX_AGE_MS, _resetExecutableBuyCacheForTests, warmPfHouseSession, resolveExecutableBuy } from "./pf_buy_preflight.ts";
export { isValidPredictClobPrice, weiToDecimal18, decimal18ToWei, isPredictFunOrderAccepted, estimatePfSharesWei } from "./pf_order_calculations.ts";
/** 默认 2%：MARKET + isMinAmountOut 类 FOK 容忍；配合检测限价 buffer 压受理后 CANCELLED */


/** house 签单串行，避免并发 nonce/余额竞态 */




/**
 * 与正式下单同口径：MARKET FOK BUY 的名义 makerAmount（对用户扣款）。
 * 供 CheckBet / 提交前余额预检，避免只按 apiBetMoney 过检、锁内才因名义更高失败。
 * @param {{
 *   tokenId: string,
 *   marketId: string,
 *   apiBetMoney: number,
 *   maxPrice: number,
 *   maxSlippageBps?: bigint,
 *   yesBook?: object|null,
 *   market?: object|null,
 * }} params
 * @returns {Promise<{ makerUsdt: number, shares: number, sharesWei: string, bookPrice: number, bookOdds: number }>}
 */






/** 预检盘口可复用的最大年龄（ms）；超时则锁内再拉一次 */




/**
 * MARKET FOK 卖出：quantityWei = 买单份额（1:1 全卖）
 * @param {{ tokenId: string, marketId: string, sharesWei: string|bigint, minPrice?: number, feeRateBps?: number, isNegRisk?: boolean, isYieldBearing?: boolean, maxSlippageBps?: bigint }} params
 */
