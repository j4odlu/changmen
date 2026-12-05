import { polymarketMarketAssetIds, polymarketGammaMarketAssetIds, polymarketMarketHasAsset, polymarketMarketAssetForOutcome, polymarketOfficialWinner, mergePolymarketClobMarket, polymarketConditionsAgree } from "@changmen/shared/pm_market_assets";
import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";
import { polymarketEqualSplitResolved, polymarketNeedsFinalResolution, polymarketWithFinalResolution, polymarketEqualSplitAmounts } from "@changmen/shared/pm_settlement";
/**
 * Polymarket 订单结算（服务端 / 运维脚本；对齐 venue-adapter/polymarket/orders.ts）
 * - 官方 tokens[].winner：判赢/输
 * [changmen 扩展] 官方赢家优先；用户授权恢复 outcomePrices ≥0.99 的提前判定。
 */

import { fetchClobMarketByConditionId } from "./clob_l2.js";
import { parseJsonArray, normalizeConditionId, gammaTokenIds, polymarketShareCount, polymarketBuyStakeUsdc, resolvePolymarketOfficialWinningAssetId, findPolymarketWinnerIndex, resolvePolymarketSettlement, isPolymarketMarketResolved, resolvePolymarketWinningAssetId, computePolymarketSettlement, computePolymarketSettlementFromOrderRaw } from "./settlement_calculations.ts";
import { unwrapGammaMarkets, rememberSettlementMarket, storeGammaMarkets, lookupGammaMarket, mapDbStatus, clobMarketToGammaShape, orderLabelsFromMarket, isHexMatchFallback } from "./settlement_market_metadata.ts";
import { fetchGammaMarketsByConditionIds, enrichMarketsFromClob } from "./settlement_market_reader.ts";
export { fetchGammaMarketsByConditionIds, enrichMarketsFromClob } from "./settlement_market_reader.ts";
export { lookupGammaMarket, mapDbStatus, clobMarketToGammaShape, orderLabelsFromMarket, isHexMatchFallback } from "./settlement_market_metadata.ts";
export { parseJsonArray, normalizeConditionId, polymarketShareCount, polymarketBuyStakeUsdc, resolvePolymarketOfficialWinningAssetId, findPolymarketWinnerIndex, resolvePolymarketSettlement, isPolymarketMarketResolved, resolvePolymarketWinningAssetId, computePolymarketSettlement, computePolymarketSettlementFromOrderRaw } from "./settlement_calculations.ts";

const POLYMARKET_GAMMA_API = "https://gamma-api.polymarket.com";
const WINNER_PRICE_MIN = 0.99;
