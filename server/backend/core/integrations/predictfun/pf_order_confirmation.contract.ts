import type * as entry from './pf_orders.js';
import * as native from './pf_order_confirmation.ts';
import type * as wallet from './pf_wallet_events.js';
import type {PfWalletSettlementHint} from './pf_wallet_events_parse.js';
const boundary: Pick<typeof entry, 'waitForPredictOrderTerminal' | 'fetchHousePredictOrderResolved' | 'awaitHouseOrderFee' | 'waitForHouseOrderTerminal'> = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const opts: entry.PfOrderPollingOptions = {attempts:raw,intervalMs:raw,feeRateBps:raw,timeoutMs:raw,fetchOrder:async()=>raw};
const calls: Promise<unknown>[] = [native.waitForPredictOrderTerminal(raw,raw,opts),native.fetchHousePredictOrderResolved(raw,opts),native.awaitHouseOrderFee(raw,raw,opts),native.waitForHouseOrderTerminal(raw,opts)];
declare const peek: typeof wallet.getHouseWalletSettlementHint;
const hint: PfWalletSettlementHint | null = peek(raw);
// @ts-expect-error Upstream confirmation payloads remain unvalidated.
const assumed: Promise<{status: string}> = native.waitForHouseOrderTerminal(raw,opts);
// @ts-expect-error Injected fetchers receive normalized string keys.
native.waitForHouseOrderTerminal(raw,{fetchOrder:(key:number)=>key});
// @ts-expect-error Confirmation is asynchronous.
const immediate: string = native.awaitHouseOrderFee(raw,raw,opts);
void [boundary,reverse,opts,calls,hint,assumed,immediate];
