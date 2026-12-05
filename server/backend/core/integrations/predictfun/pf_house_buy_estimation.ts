import type {PfRawOrderbook, PfBookMarketInput} from './pf_orderbook.js';
export interface PfHouseBuyEstimate {makerUsdt: number; shares: number; sharesWei: string; bookPrice: number; bookOdds: number}
import {truncateOddsTo3} from '@changmen/shared/odds_format';
import {fetchPredictMarket, fetchPredictOrderbook} from './pf_api.js';
import {bestAskFromPredictBook, executableBuyBook, filterAsksByMaxPrice} from './pf_orderbook.js';
import {roundUsdt} from './pf_ledger.js';
import {weiToDecimal18} from './pf_order_calculations.ts';
import {parseUsdtToWei} from './pf_order_preparation.ts';
import {prepareHouseSigner} from './pf_house_order_signer.ts';

export const DEFAULT_SLIPPAGE_BPS = 200n;

export async function estimateHouseMarketBuyMakerUsdt(params: Record<string, unknown>): Promise<PfHouseBuyEstimate> {
  const { Side, orderBuilder } = await prepareHouseSigner();
  let bookRaw: unknown = params.yesBook || null;
  let market: unknown = params.market || null;
  if (!bookRaw || !market) {
    [bookRaw, market] = await Promise.all([
      fetchPredictOrderbook(params.marketId),
      fetchPredictMarket(params.marketId),
    ]);
  }
  if (!bookRaw)
    throw new Error("盘口为空，无法估算名义金额");

  const sideBook = executableBuyBook(bookRaw as PfRawOrderbook, market as PfBookMarketInput | null | undefined, params.tokenId);
  const cappedAsks = filterAsksByMaxPrice(sideBook.asks ?? [], params.maxPrice);
  if (!cappedAsks.length)
    throw new Error("盘口价高于检测价或无 asks，无法估算名义金额");

  const book = {
    marketId: Number(params.marketId),
    updateTimestampMs: Number(sideBook.updateTimestampMs ?? (bookRaw as PfRawOrderbook).updateTimestampMs ?? Date.now()),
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
  const bookPrice = bestAskFromPredictBook({ asks: cappedAsks });
  return {
    makerUsdt: roundUsdt(weiToDecimal18(amounts.makerAmount)),
    shares: weiToDecimal18(amounts.takerAmount),
    sharesWei: String(amounts.takerAmount),
    bookPrice,
    bookOdds: truncateOddsTo3(1 / bookPrice),
  };
}
