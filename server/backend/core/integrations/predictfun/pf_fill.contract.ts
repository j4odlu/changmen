import type * as entry from './pf_fill.js';
import * as native from './pf_fill_calculations.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const official: entry.PfOfficialFillInput = {amount:raw,amountFilled:raw,order:{makerAmount:raw,takerAmount:raw,side:raw},fill:raw,pfExecutedValueWei:raw};
const shares: entry.PfBuyFillShares = native.extractBuyFillShares(official, raw);
const sell: entry.PfSellFill = native.extractSellFill(official,{fallbackSharesWei:raw,fallbackProceedsUsdt:raw});
const cost: number = native.extractBuyFillCostUsdt(official,raw,{excludeMakerAmount:raw});
const notional: number | undefined = native.extractBuyNotionalUsdt(official,{shares:raw,bookPrice:raw,fallbackUsdt:raw});
const quantity: bigint = native.parsePredictQuantityToWei(raw);
const signal: boolean = native.hasBuyFillCostSignal(official);
const side: 'buy' | 'sell' = sell.side;
// @ts-expect-error Exact share quantities stay bigint.
const floating: number = shares.sharesWei;
// @ts-expect-error Invalid notional inputs can produce undefined.
const certain: number = native.computePfNotionalUsdt({shares:raw});
// @ts-expect-error Cost options are an object when explicitly supplied.
native.extractBuyFillCostUsdt(official,0,null);
// @ts-expect-error Only the documented maker-exclusion option exists.
native.extractBuyFillCostUsdt(official,0,{excludeTakerAmount:true});
// @ts-expect-error Fill calculations are synchronous.
const asynchronous: Promise<entry.PfSellFill> = native.extractSellFill(official);
void [boundary,reverse,shares,sell,cost,notional,quantity,signal,side,floating,certain,asynchronous];
