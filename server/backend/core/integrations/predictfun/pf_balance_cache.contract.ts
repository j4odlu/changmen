import type * as entry from './pf_player_account.js';
import * as native from './pf_account_balance_cache.ts';
const boundary: Pick<typeof entry, 'syncAccountRowInKv' | 'resolvePfBalance'> = native;
const reverse: typeof native = boundary;
const balance: Promise<number> = native.resolvePfBalance({totalBalance: 0, credit: 4}, 'owner', 7);
const cache: Promise<unknown> = native.syncAccountRowInKv(7, {balance: 4}, 'owner');
// @ts-expect-error Legacy balance resolution remains asynchronous.
const immediate: number = native.resolvePfBalance();
// @ts-expect-error Raw cache response requires narrowing.
async function unvalidated() {return (await native.syncAccountRowInKv()).balance;}
// @ts-expect-error No new persistence options are accepted.
native.resolvePfBalance({}, 'owner', 7, {retry: true});
void [boundary, reverse, balance, cache, immediate, unvalidated];
