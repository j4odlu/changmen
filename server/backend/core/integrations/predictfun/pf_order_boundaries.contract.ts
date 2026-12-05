import type * as sync from './pf_sync_official.js';
import type * as entry from './pf_server_order.js';
import * as lookup from './pf_official_order_lookup.ts';
import * as persistence from './pf_server_order_persistence.ts';
const lookupBoundary: Pick<typeof sync, 'lookupOfficialOrder'> = lookup;
const lookupReverse: typeof lookup = lookupBoundary;
const saveBoundary: typeof entry = persistence;
const saveReverse: typeof persistence = saveBoundary;
const official: Promise<unknown> = lookup.lookupOfficialOrder({pfUserSigned: true}, 'id', {jwt: 'token'});
const saved: Promise<boolean> = persistence.upsertPfServerOrder(7, [{orderId: 'buy'}], 'owner');
const raw: Promise<unknown> = lookup.lookupOfficialOrder(null, 0, null);
// @ts-expect-error Persistence success is asynchronous.
const immediate: boolean = persistence.upsertPfServerOrder();
// @ts-expect-error Official lookup does not accept extra request overrides.
lookup.lookupOfficialOrder({}, 'id', {}, {house: true});
// @ts-expect-error The fixed provider cannot be overridden by callers.
persistence.upsertPfServerOrder(7, [], 'owner', 'Other');
// @ts-expect-error Upstream payload fields require explicit narrowing.
async function unvalidated() {return (await lookup.lookupOfficialOrder()).status;}
void [lookupBoundary, lookupReverse, saveBoundary, saveReverse, official, saved, raw, immediate, unvalidated];
