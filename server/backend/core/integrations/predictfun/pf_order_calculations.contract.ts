import type * as entry from './pf_order_service.js';
import * as native from './pf_order_calculations.ts';
const boundary: Pick<typeof entry,'isValidPredictClobPrice' | 'weiToDecimal18' | 'decimal18ToWei' | 'isPredictFunOrderAccepted' | 'estimatePfSharesWei'> = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const price: boolean = native.isValidPredictClobPrice(raw);
const decimal: number = native.weiToDecimal18(raw);
const wei: bigint = native.decimal18ToWei(raw);
const accepted: boolean = native.isPredictFunOrderAccepted(raw);
const shares: bigint = native.estimatePfSharesWei(raw,raw);
// @ts-expect-error Wei conversion returns bigint, preserving exact integer output.
const lossy: number = native.decimal18ToWei(raw);
// @ts-expect-error Acceptance is synchronous.
const asynchronous: Promise<boolean> = native.isPredictFunOrderAccepted(raw);
void [boundary,reverse,price,decimal,wei,accepted,shares,lossy,asynchronous];
