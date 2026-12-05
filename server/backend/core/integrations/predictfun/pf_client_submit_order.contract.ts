import {handlePfSubmitOrder} from './pf_client_submit_order.ts';
import type {PfSubmitOrderResult} from './pf_client_submit_order.ts';
const pending: Promise<PfSubmitOrderResult> = handlePfSubmitOrder({mode: 'userSigned'}, 'owner');
declare const result: PfSubmitOrderResult;
if (result.ok) {
 const id: string = result.info.orderId;
 const pending: true = result.info.pending;
 const odds: number = result.info.bookOdds;
 const code: unknown = result.info.code;
 void [id, pending, odds, code];
} else {
 const message: string = result.msg;
 const recoveryHash: string | undefined = result.info?.pfOrderHash;
 void [message, recoveryHash];
}
// @ts-expect-error Buy submission remains asynchronous.
const immediate: PfSubmitOrderResult = handlePfSubmitOrder();
// @ts-expect-error Successful upstream code is opaque without validation.
const validatedCode: Promise<{ok: true; info: {code: string}}> = handlePfSubmitOrder();
void [pending, immediate, validatedCode];
