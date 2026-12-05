import type * as entry from './pf_order_service.js';
import {createAndSubmitHouseMarketBuy} from './pf_house_buy_submission.ts';
const boundary: typeof entry.createAndSubmitHouseMarketBuy = createAndSubmitHouseMarketBuy;
type Result = Awaited<ReturnType<typeof createAndSubmitHouseMarketBuy>>;
declare const result: Result;
const price: number = result.bookPrice;
const maker: number = result.makerUsdt;
const shares: string = result.sharesWei;
const fok: boolean = result.requestBody.data.isFillOrKill;
const raw: unknown = result.result;
// @ts-expect-error Submission remains asynchronous.
const immediate: Result = createAndSubmitHouseMarketBuy({});
// @ts-expect-error A request argument remains required.
createAndSubmitHouseMarketBuy();
// @ts-expect-error Raw upstream POST results require narrowing.
const accepted: boolean = result.result.success;
void [boundary, price, maker, shares, fok, raw, immediate, accepted];
