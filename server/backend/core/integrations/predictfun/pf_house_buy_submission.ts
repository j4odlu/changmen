import type {PfRawOrderbook, PfBookMarketInput} from './pf_orderbook.js';
interface PfBuyMarketInput extends PfBookMarketInput {feeRateBps?: unknown; isNegRisk?: unknown; isYieldBearing?: unknown}
interface PfPostResponseView {data?: {orderId?: unknown} | null; success?: unknown}
import {truncateOddsTo3} from '@changmen/shared/odds_format';
import {fetchPredictMarket, fetchPredictOrderbook, predictFunPost} from './pf_api.js';
import {bestAskFromPredictBook, executableBuyBook, filterAsksByMaxPrice} from './pf_orderbook.js';
import {assertPredictMarketTradable} from './pf_market_guard.js';
import {resolvePfHouseMaxStakeUsdt} from './house_credentials.js';
import {roundUsdt} from './pf_ledger.js';
import {weiToDecimal18} from './pf_order_calculations.ts';
import {parseUsdtToWei} from './pf_order_preparation.ts';
import {prepareHouseSigner} from './pf_house_order_signer.ts';
import {DEFAULT_SLIPPAGE_BPS} from './pf_house_buy_estimation.ts';

export async function createAndSubmitHouseMarketBuy(params: Record<string, unknown>) {
  const maxStake = resolvePfHouseMaxStakeUsdt();
  if (Number(params.apiBetMoney) > maxStake + 1e-9)
    throw new Error(`单笔超过上限 ${maxStake} USDT`);

  const t0 = Date.now();
  const logStep = (step: string) => {
    console.info(`[Pf_SubmitBuy] ${step} market=${params.marketId} +${Date.now() - t0}ms`);
  };
  logStep("start");

  const { Side, orderBuilder, maker, jwt } = await prepareHouseSigner();
  logStep("signer_ready");

  let bookRaw: PfRawOrderbook | null | undefined = params.yesBook as PfRawOrderbook | null | undefined || null;
  let market: PfBuyMarketInput | null | undefined = params.market as PfBuyMarketInput | null | undefined || null;
  if (!bookRaw || !market) {
    [bookRaw, market] = await Promise.all([
      fetchPredictOrderbook(params.marketId),
      fetchPredictMarket(params.marketId),
    ]) as [PfRawOrderbook | null | undefined, PfBuyMarketInput | null | undefined];
    logStep("book_fetched");
  }
  else {
    logStep("book_reused");
  }
  if (!bookRaw)
    throw new Error("下单前 orderbook 为空");

  const tradableBuy = assertPredictMarketTradable(market);
  if (!tradableBuy.ok)
    throw new Error(tradableBuy.msg);

  const sideBook = executableBuyBook(bookRaw, market, params.tokenId);
  const cappedAsks = filterAsksByMaxPrice(sideBook.asks ?? [], params.maxPrice);
  if (!cappedAsks.length)
    throw new Error("下单前盘口价高于检测价或无 asks");

  const book = {
    marketId: Number(params.marketId),
    updateTimestampMs: Number(sideBook.updateTimestampMs ?? bookRaw.updateTimestampMs ?? Date.now()),
    asks: cappedAsks,
    bids: sideBook.bids ?? [],
  };

  const slippageBps = params.maxSlippageBps as bigint | null | undefined ?? DEFAULT_SLIPPAGE_BPS;
  const amounts = orderBuilder.getMarketOrderAmounts(
    {
      side: Side.BUY,
      valueWei: parseUsdtToWei(params.apiBetMoney),
      slippageBps,
      isMinAmountOut: true,
    },
    book,
  );

  const makerUsdt = weiToDecimal18(amounts.makerAmount);
  if (makerUsdt > maxStake + 1e-9)
    throw new Error(`单笔名义超过上限 ${maxStake} USDT（名义 ${roundUsdt(makerUsdt)}）`);
  // 对用户扣名义 makerAmount；余额须盖过名义（可高于 apiBetMoney）
  if (params.availableBalance != null) {
    const bal = Number(params.availableBalance);
    if (Number.isFinite(bal) && makerUsdt > bal + 1e-9) {
      throw new Error(`可用余额不足（${roundUsdt(bal)} < 名义 ${roundUsdt(makerUsdt)} USDT）`);
    }
  }

  const feeRateBps = Number(params.feeRateBps ?? market?.feeRateBps ?? 0) || 0;
  const order = orderBuilder.buildOrder("MARKET", {
    maker,
    signer: maker,
    side: Side.BUY,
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
  logStep("signed");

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

  logStep("post_orders");
  const result = await predictFunPost("/v1/orders", body, jwt);
  logStep(`post_ok accepted=${Boolean((result as PfPostResponseView | null | undefined)?.data?.orderId || (result as PfPostResponseView | null | undefined)?.success)}`);
  const bookPrice = bestAskFromPredictBook({ asks: cappedAsks });
  return {
    requestBody: body,
    result,
    bookPrice,
    bookOdds: truncateOddsTo3(1 / bookPrice),
    signerAddress: maker,
    /** BUY：taker=份额 wei */
    sharesWei: String(amounts.takerAmount),
    shares: weiToDecimal18(amounts.takerAmount),
    /** BUY：maker=名义 USDT（对用户扣款/展示） */
    makerUsdt: roundUsdt(makerUsdt),
  };
}
