import type {PfRawOrderbook, PfBookMarketInput} from './pf_orderbook.js';
interface PfSellMarketInput extends PfBookMarketInput {feeRateBps?: unknown; isNegRisk?: unknown; isYieldBearing?: unknown}
import {truncateOddsTo3} from '@changmen/shared/odds_format';
import {fetchPredictMarket, fetchPredictOrderbook, predictFunPost} from './pf_api.js';
import {bestBidFromPredictBook, executableSellBook, filterBidsByMinPrice} from './pf_orderbook.js';
import {assertPredictMarketTradable} from './pf_market_guard.js';
import {weiToDecimal18} from './pf_order_calculations.ts';
import {prepareHouseSigner} from './pf_house_order_signer.ts';
import {DEFAULT_SLIPPAGE_BPS} from './pf_house_buy_estimation.ts';

export async function createAndSubmitHouseMarketSell(params: Record<string, unknown>) {
  const sharesWei = BigInt(String(params.sharesWei ?? "0"));
  if (sharesWei <= 0n)
    throw new Error("卖出份额无效");

  const { Side, orderBuilder, maker, jwt } = await prepareHouseSigner();

  const [bookRaw, market] = await Promise.all([
    fetchPredictOrderbook(params.marketId),
    fetchPredictMarket(params.marketId),
  ]) as [PfRawOrderbook | null | undefined, PfSellMarketInput | null | undefined];
  if (!bookRaw)
    throw new Error("卖出前 orderbook 为空");

  const tradableSell = assertPredictMarketTradable(market);
  if (!tradableSell.ok)
    throw new Error(tradableSell.msg);

  const sideBook = executableSellBook(bookRaw, market, params.tokenId);
  const minPrice = params.minPrice;
  const cappedBids = filterBidsByMinPrice(sideBook.bids ?? [], minPrice);
  if (!cappedBids.length) {
    const best = bestBidFromPredictBook(sideBook);
    throw new Error(
      best > 0
        ? `Predict.fun 买盘低于底价（best bid ${best}）`
        : "Predict.fun 盘口无 bids，无法市价卖出",
    );
  }

  const book = {
    marketId: Number(params.marketId),
    updateTimestampMs: Number(sideBook.updateTimestampMs ?? bookRaw.updateTimestampMs ?? Date.now()),
    asks: sideBook.asks ?? [],
    bids: cappedBids,
  };

  const slippageBps = params.maxSlippageBps as bigint | null | undefined ?? DEFAULT_SLIPPAGE_BPS;
  const amounts = orderBuilder.getMarketOrderAmounts(
    {
      side: Side.SELL,
      quantityWei: sharesWei,
      slippageBps,
    },
    book,
  );

  const feeRateBps = Number(params.feeRateBps ?? market?.feeRateBps ?? 0) || 0;
  const order = orderBuilder.buildOrder("MARKET", {
    maker,
    signer: maker,
    side: Side.SELL,
    tokenId: params.tokenId as string,
    makerAmount: amounts.makerAmount,
    takerAmount: amounts.takerAmount,
    nonce: 0n,
    feeRateBps,
  });

  const typedData = orderBuilder.buildTypedData(order, {
    isNegRisk: Boolean(params.isNegRisk ?? market?.isNegRisk),
    isYieldBearing: Boolean(params.isYieldBearing ?? market?.isYieldBearing),
  });
  const signedOrder = await orderBuilder.signTypedDataOrder(typedData);
  const hash = orderBuilder.buildTypedDataHash(typedData);

  const body = {
    data: {
      order: { ...signedOrder, hash },
      pricePerShare: amounts.pricePerShare.toString(),
      strategy: "MARKET",
      slippageBps: slippageBps.toString(),
      isFillOrKill: true,
      isMinAmountOut: amounts.isMinAmountOut,
    },
  };

  const result = await predictFunPost("/v1/orders", body, jwt);
  const bookPrice = bestBidFromPredictBook({ bids: cappedBids });
  /** SELL：taker≈USDT 回款 wei */
  const proceeds = weiToDecimal18(amounts.takerAmount);
  return {
    requestBody: body,
    result,
    bookPrice,
    bookOdds: bookPrice > 0 ? truncateOddsTo3(1 / bookPrice) : 0,
    signerAddress: maker,
    sharesWei: String(sharesWei),
    shares: weiToDecimal18(sharesWei),
    proceedsUsdt: proceeds,
    pricePerShare: weiToDecimal18(amounts.pricePerShare) || bookPrice,
  };
}
