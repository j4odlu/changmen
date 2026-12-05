import type {PfExecutableBuyInput} from './pf_order_service.js';
import type {PfRawOrderbook, PfBookMarketInput, PfOutcomeOrderbook, PfPriceLevel} from './pf_orderbook.js';
export interface PfExecutableBuyQuote {
 bookPrice: number; bookOdds: number; bookFetchedAt: number; feeRateBps: number;
 isNegRisk: boolean; isYieldBearing: boolean; market: unknown; yesBook: unknown;
 sideBook?: PfOutcomeOrderbook | null; cappedAsks?: PfPriceLevel[] | null;
}
type MarketFlags = {feeRateBps?: unknown; isNegRisk?: unknown; isYieldBearing?: unknown};
import {truncateOddsTo3} from '@changmen/shared/odds_format';
import {fetchPredictMarket, fetchPredictOrderbook} from './pf_api.js';
import {bestAskFromPredictBook, executableBuyBook, filterAsksByMaxPrice, assertPredictFokBuyDepth} from './pf_orderbook.js';
import {assertPredictMarketTradable} from './pf_market_guard.js';
import {isValidPredictClobPrice} from './pf_order_calculations.ts';
import {executableBuyCacheKey} from './pf_order_preparation.ts';

export const REUSE_BOOK_MAX_AGE_MS = Number(process.env.PF_HOUSE_REUSE_BOOK_MS || 800);

/** check→submit 短缓存：同 market/token/maxPrice 少打 orderbook+market */
/** @type {Map<string, { at: number, value: object }>} */
const executableBuyCache = new Map<string, {at: number; value: PfExecutableBuyQuote}>();



/** @internal 单测 */
export function _resetExecutableBuyCacheForTests(): void {
  executableBuyCache.clear();
}

/** 进程启动预热已下线（用户自签不依赖 house OrderBuilder） */
export async function warmPfHouseSession(): Promise<{ok: false; skipped: true; removed: true}> {
  return { ok: false, skipped: true, removed: true };
}

export async function resolveExecutableBuy({
  tokenId,
  marketId,
  detectionOdds,
  maxPrice,
  apiBetMoney,
}: PfExecutableBuyInput): Promise<PfExecutableBuyQuote> {
  if (!isValidPredictClobPrice(maxPrice))
    throw new Error(`无效检测价 ${maxPrice}（赔率 ${detectionOdds}）`);
  if (!marketId)
    throw new Error("缺少 Predict.fun marketId");

  const cacheKey = executableBuyCacheKey(marketId, tokenId, maxPrice);
  const cached = executableBuyCache.get(cacheKey);
  let value = cached && Date.now() - cached.at <= REUSE_BOOK_MAX_AGE_MS
    ? cached.value
    : null;

  if (!value) {
    const [yesBook, market] = await Promise.all([
      fetchPredictOrderbook(marketId),
      fetchPredictMarket(marketId),
    ]);
    if (!yesBook)
      throw new Error(`Predict.fun orderbook 为空（market ${marketId}）`);

    const book = executableBuyBook(yesBook as PfRawOrderbook, market as PfBookMarketInput | null | undefined, tokenId);
    const tradable = assertPredictMarketTradable(market);
    if (!tradable.ok)
      throw new Error(tradable.msg);
    const asks = filterAsksByMaxPrice(book.asks ?? [], maxPrice);
    if (!asks.length) {
      const best = bestAskFromPredictBook(book);
      const liveOdds = best > 0 ? truncateOddsTo3(1 / best) : 0;
      const detectOdds = Number(detectionOdds) > 1 ? truncateOddsTo3(detectionOdds as number) : 0;
      console.info("[Pf_RejectBucket] price_above_detection", {
        marketId,
        maxPrice,
        bestAsk: best || null,
      });
      throw new Error([
        "Predict.fun 盘口价高于检测价，整单取消",
        best > 0
          ? `- 现价 ${best}（赔率 ${liveOdds}）高于检测上限 ${maxPrice}`
            + (detectOdds > 1 ? `（页面检测赔率 ${detectOdds}）` : "")
          : "- 盘口无卖单",
        "- 列表赔率刷新有滞后；请等盘口跟上后再下（预检不会用现价改 fo）",
      ].join("\n"));
    }

    const bookPrice = bestAskFromPredictBook({ asks });
    if (!isValidPredictClobPrice(bookPrice))
      throw new Error("Predict.fun 盘口无有效 best ask");

    value = {
      bookPrice,
      bookOdds: truncateOddsTo3(1 / bookPrice),
      bookFetchedAt: Date.now(),
      feeRateBps: Number((market as MarketFlags | null | undefined)?.feeRateBps ?? 0) || 0,
      isNegRisk: Boolean((market as MarketFlags | null | undefined)?.isNegRisk),
      isYieldBearing: Boolean((market as MarketFlags | null | undefined)?.isYieldBearing),
      market,
      sideBook: book,
      yesBook,
      cappedAsks: asks,
    };
    executableBuyCache.set(cacheKey, { at: Date.now(), value });
  }

  // 深度按本笔金额验（不进 cache key）：与 PM 预检同语义，FOK 须整笔可成交
  const depthAsks = value.cappedAsks
    ?? filterAsksByMaxPrice(value.sideBook?.asks ?? [], maxPrice);
  assertPredictFokBuyDepth(depthAsks, apiBetMoney);

  return value;
}
