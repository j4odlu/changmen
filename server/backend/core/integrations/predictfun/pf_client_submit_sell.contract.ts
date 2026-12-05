import {handlePfSubmitSell} from './pf_client_submit_sell.ts';
import type {PfSubmitSellResult} from './pf_client_submit_sell.ts';
const pending: Promise<PfSubmitSellResult> = handlePfSubmitSell({mode: 'userSigned', buyOrderId: 'buy'}, 'owner');
declare const result: PfSubmitSellResult;
if (result.ok) {
 const raw: unknown = result.info;
 void raw;
 // @ts-expect-error Execution info remains opaque until the caller narrows it.
 result.info.sellOrderId;
} else {
 const message: string = result.msg;
 void message;
}
// @ts-expect-error Sell submission remains asynchronous.
const immediate: PfSubmitSellResult = handlePfSubmitSell();
void [pending, immediate];
