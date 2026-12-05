import {flattenPolymarketTrades, indexPolymarketBuyTrades, fetchPolymarketTradesSince, fetchPolymarketTradesById, fetchClobMarketByConditionId} from './clob_trade_reads.ts';
import type {PmClobTradeRow} from './clob_trade_reads.ts';
const flattened: PmClobTradeRow[] = flattenPolymarketTrades([], new Set<string>());
const indexed: Map<string, PmClobTradeRow & {size: string}> = indexPolymarketBuyTrades([]);
const pages: Promise<unknown[]> = fetchPolymarketTradesSince({token: 'synthetic', afterSec: 1});
const single: Promise<unknown[]> = fetchPolymarketTradesById({tradeId: 'id'});
const market: Promise<object | null> = fetchClobMarketByConditionId('condition');
// @ts-expect-error Trade reads remain asynchronous.
const immediate: unknown[] = fetchPolymarketTradesSince({});
// @ts-expect-error Raw upstream rows are not newly validated by the reader.
const assumed: PmClobTradeRow[] = await pages;
// @ts-expect-error Projection requires an evidence sequence.
flattenPolymarketTrades(null);
void [flattened, indexed, pages, single, market, immediate, assumed];
