import type * as entry from './pf_order_service.js';
import * as native from './pf_buy_preflight.ts';
import type {PfExecutableBuyQuote} from './pf_buy_preflight.ts';
const boundary: Pick<typeof entry, 'REUSE_BOOK_MAX_AGE_MS' | '_resetExecutableBuyCacheForTests' | 'warmPfHouseSession' | 'resolveExecutableBuy'> = native;
const ttl: number = native.REUSE_BOOK_MAX_AGE_MS;
const cleared: void = native._resetExecutableBuyCacheForTests();
const warmed: Promise<{ok: false; skipped: true; removed: true}> = native.warmPfHouseSession();
const quote: Promise<PfExecutableBuyQuote> = native.resolveExecutableBuy({marketId: 'm', tokenId: 'yes', maxPrice: 0.5, apiBetMoney: 5});
// @ts-expect-error A quote is resolved asynchronously.
const immediate: PfExecutableBuyQuote = native.resolveExecutableBuy({});
// @ts-expect-error Destructured request remains required.
native.resolveExecutableBuy();
// @ts-expect-error Successful upstream market payloads require narrowing.
async function unvalidated() {return (await native.resolveExecutableBuy({})).market.status;}
void [boundary, ttl, cleared, warmed, quote, immediate, unvalidated];
