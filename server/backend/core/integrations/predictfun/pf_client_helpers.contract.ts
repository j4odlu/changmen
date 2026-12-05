import {assertPfPlayer, alignPfOrderWithOfficial} from './pf_client_order_helpers.ts';
import type {PfClientPlayerGate, PfClientOrderAlignment} from './pf_client_order_helpers.ts';
const gate: Promise<PfClientPlayerGate> = assertPfPlayer({playerId: '7'}, {owner: 'raw'});
const aligned: Promise<PfClientOrderAlignment> = alignPfOrderWithOfficial(7, 'owner', {}, 'jwt');
declare const result: PfClientOrderAlignment;
const found: boolean = result.found;
const refunded: boolean = result.refunded;
const settlement: 'filled' | 'unfilled' | 'timeout' = result.settlement;
// @ts-expect-error Raw synchronization results require narrowing before projection field access.
const id: string = result.venueOrder.orderId;
// @ts-expect-error The account gate remains asynchronous.
const immediate: PfClientPlayerGate = assertPfPlayer();
void [gate, aligned, found, refunded, settlement, id, immediate];
