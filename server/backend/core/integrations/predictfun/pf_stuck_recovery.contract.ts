import type * as entry from './pf_recover_stuck.js';
import type {PfClosingRecovery, PfStuckRecoveryResult, PfStuckListingResult} from './pf_recover_stuck.js';
import * as native from './pf_stuck_order_recovery.ts';
import {executePfSellInLock} from './pf_exec_sell.js';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const recovery: Promise<PfStuckRecoveryResult> = native.recoverPfStuckOrdersForPlayer(7, 'owner');
const listing: Promise<PfStuckListingResult> = native.listPfStuckOrdersForPlayer();
const sell: Promise<unknown> = executePfSellInLock({playerId: 7, userId: 'owner', buyOrderId: 'buy'});
function checked(row: PfClosingRecovery): unknown {return row.ok ? row.info : row.msg;}
// @ts-expect-error Recovery results are asynchronous.
const immediate: PfStuckRecoveryResult = native.recoverPfStuckOrdersForPlayer();
// @ts-expect-error Recovery orchestration does not accept additional options.
native.recoverPfStuckOrdersForPlayer(7, 'owner', {parallel: true});
// @ts-expect-error The existing sell service requires its request object.
executePfSellInLock();
// @ts-expect-error Successful recovery items require the untouched sell result.
const incomplete: PfClosingRecovery = {buyOrderId: 'buy', ok: true};
void [boundary, reverse, recovery, listing, sell, checked, immediate, incomplete];
