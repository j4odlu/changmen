import type * as entry from './pf_order_service.js';
import {createAndSubmitHouseMarketSell} from './pf_house_sell_submission.ts';
const boundary: typeof entry.createAndSubmitHouseMarketSell = createAndSubmitHouseMarketSell;
type Result = Awaited<ReturnType<typeof createAndSubmitHouseMarketSell>>;
declare const result: Result;
const price: number = result.bookPrice;
const proceeds: number = result.proceedsUsdt;
const shares: string = result.sharesWei;
const fok: boolean = result.requestBody.data.isFillOrKill;
const raw: unknown = result.result;
// @ts-expect-error Submission remains asynchronous.
const immediate: Result = createAndSubmitHouseMarketSell({});
// @ts-expect-error A request argument remains required.
createAndSubmitHouseMarketSell();
// @ts-expect-error Raw upstream POST results require narrowing.
const accepted: boolean = result.result.success;
void [boundary, price, proceeds, shares, fok, raw, immediate, accepted];
