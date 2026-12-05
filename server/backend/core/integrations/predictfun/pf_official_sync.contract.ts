import {syncOfficialOrderToRds} from './pf_official_order_sync.ts';
import type {PfOfficialSyncResult} from './pf_sync_official.js';
const pending: Promise<PfOfficialSyncResult> = syncOfficialOrderToRds(7, 'owner', {status: 'Pending'}, {status: 'FILLED'});
declare const result: Awaited<typeof pending>;
const refunded: boolean = result.refunded;
const settlement: 'filled' | 'unfilled' | 'timeout' = result.settlement;
const venue: unknown = result.venueOrder;
// @ts-expect-error Status synchronization remains asynchronous.
const immediate: PfOfficialSyncResult = syncOfficialOrderToRds();
// @ts-expect-error Public order projection remains opaque at this existing boundary.
const id: string = result.venueOrder.orderId;
void [pending, refunded, settlement, venue, immediate, id];
