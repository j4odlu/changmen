import {handlePfGetOrders} from './pf_client_get_orders.ts';
import type {PfGetOrdersResult} from './pf_client_get_orders.ts';
const pending: Promise<PfGetOrdersResult> = handlePfGetOrders({jwt: 'jwt'}, 'owner');
declare const result: PfGetOrdersResult;
if (result.ok) {
 const refunded: number = result.info.refundedCount;
 const settled: number = result.info.settledCount;
 const ownerScope: unknown = result.info.playerId;
 const id: unknown = result.info.orders[0]?.orderId;
 void [refunded, settled, ownerScope, id];
 // @ts-expect-error Official response payloads remain absent from the public DTO.
 result.info.orders[0]?.official;
} else {
 const message: string = result.msg;
 void message;
}
// @ts-expect-error Order-list queries remain asynchronous.
const immediate: PfGetOrdersResult = handlePfGetOrders();
void [pending, immediate];
