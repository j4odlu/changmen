import type * as entry from './pf_order_service.js';
import * as native from './pf_house_buy_estimation.ts';
import type {PfHouseBuyEstimate} from './pf_house_buy_estimation.ts';
const boundary: typeof entry.estimateHouseMarketBuyMakerUsdt = native.estimateHouseMarketBuyMakerUsdt;
const estimate: Promise<PfHouseBuyEstimate> = native.estimateHouseMarketBuyMakerUsdt({marketId: 'm', apiBetMoney: 5});
const bps: 200n = native.DEFAULT_SLIPPAGE_BPS;
// @ts-expect-error Estimated amounts remain asynchronous.
const immediate: PfHouseBuyEstimate = native.estimateHouseMarketBuyMakerUsdt({});
// @ts-expect-error A request argument remains required.
native.estimateHouseMarketBuyMakerUsdt();
void [boundary, estimate, bps, immediate];
