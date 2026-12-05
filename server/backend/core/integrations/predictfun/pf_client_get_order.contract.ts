import {handlePfGetOrder} from './pf_client_get_order.ts';
import type {PfGetOrderResult} from './pf_client_get_order.ts';
const pending: Promise<PfGetOrderResult> = handlePfGetOrder({orderId: 'buy'}, 'owner');
declare const result: PfGetOrderResult;
if (result.ok) {
 const found: boolean = result.info.found;
 const refunded: boolean = result.info.refunded;
 const id: unknown = result.info.orderId;
 void [found, refunded, id];
 // @ts-expect-error Upstream official payloads are absent from the public DTO.
 result.info.official;
} else {
 const message: string = result.msg;
 void message;
}
// @ts-expect-error Single-order queries remain asynchronous.
const immediate: PfGetOrderResult = handlePfGetOrder();
void [pending, immediate];
