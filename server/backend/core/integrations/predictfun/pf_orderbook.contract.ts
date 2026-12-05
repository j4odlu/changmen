import type * as entry from './pf_orderbook.js';
import * as native from './pf_orderbook_calculations.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const book: entry.PfRawOrderbook = {asks:raw,bids:raw,marketId:raw,updateTimestampMs:raw};
const outcome: entry.PfOutcomeOrderbook = native.executableBuyBook(book,{outcomes:raw,decimalPrecision:raw},raw);
const sell: entry.PfOutcomeOrderbook = native.executableSellBook(book);
const converted: entry.PfOutcomeOrderbook = native.orderbookForOutcomeBuy(book,{isYesOutcome:raw});
const price: number = native.getPredictComplement(raw,raw);
const ask: number = native.bestAskFromPredictBook(book);
const bid: number = native.bestBidFromPredictBook(book);
const yes: boolean = native.isPredictYesOutcomeToken(raw,raw);
const levels = [[0.4,10,'tag']] as const;
const asks: (typeof levels)[number][] = native.filterAsksByMaxPrice(levels,raw);
const bids: (typeof levels)[number][] = native.filterBidsByMinPrice(levels,raw);
const depth: void = native.assertPredictFokBuyDepth(outcome.asks,raw);
// @ts-expect-error Normalized prices stay numeric.
const text: string = outcome.asks[0][0];
// @ts-expect-error Normalized levels contain exactly price and size.
const tooLong: entry.PfPriceLevel = [0.4,10,1];
// @ts-expect-error Filtering retains the original input tuple type.
const changed: [number,number][] = native.filterAsksByMaxPrice(levels,raw);
// @ts-expect-error FOK depth checks are synchronous.
const asynchronous: Promise<void> = native.assertPredictFokBuyDepth(raw,raw);
void [boundary,reverse,outcome,sell,converted,price,ask,bid,yes,asks,bids,depth,text,tooLong,changed,asynchronous];
