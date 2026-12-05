import {handlePmGetSubmission, handlePmGetPendingOrders} from './submission_query_handlers.ts';
import type {PmSubmission, PmPendingOrderReceipt} from '@changmen/shared/pm_submission';
const query = handlePmGetSubmission({playerId: 317, orderId: 'order'}, 'owner');
const pending = handlePmGetPendingOrders({playerId: 317}, 'owner');
declare const snapshot: Awaited<typeof query>;
declare const receipts: Awaited<typeof pending>;
if (snapshot.ok) {const info: PmSubmission | null = snapshot.info; void info;}
if (receipts.ok) {const info: PmPendingOrderReceipt[] = receipts.info; void info;}
// @ts-expect-error Snapshot queries remain asynchronous.
const immediate: PmSubmission | null = handlePmGetSubmission({}, 'owner');
// @ts-expect-error A query body is required at the typed boundary.
handlePmGetPendingOrders(null, 'owner');
if (receipts.ok) {
  // @ts-expect-error Private log credentials are not exposed on pending receipts.
  const signature: string = receipts.info[0]!.signature;
  void signature;
}
void [query, pending, snapshot, receipts, immediate];
