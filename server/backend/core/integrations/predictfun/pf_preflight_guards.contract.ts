import type * as bindingEntry from './pf_account_bind.js';
import type * as marketEntry from './pf_market_guard.js';
import * as binding from './pf_account_binding_checks.ts';
import * as market from './pf_market_tradability.ts';
const bindingBoundary: Pick<typeof bindingEntry,'resolvePfPredictAccountAddress'|'assertSignedOrderMatchesPredictAccount'> = binding;
const reverseBinding: typeof binding = bindingBoundary;
const marketBoundary: typeof marketEntry = market;
const reverseMarket: typeof market = marketBoundary;
declare const raw: unknown;
declare const read: typeof bindingEntry.loadPfPlayerPredictAccount;
const loaded: Promise<string> = read(raw);
const address: string = binding.resolvePfPredictAccountAddress({venueMemberId:raw,accountData:raw});
const accountCheck: bindingEntry.PfAccountBindingResult = binding.assertSignedOrderMatchesPredictAccount(raw,raw);
const marketCheck: marketEntry.PfMarketTradableResult = market.assertPredictMarketTradable(raw);
if(!accountCheck.ok){const message: string=accountCheck.msg;void message;}
// @ts-expect-error Successful guards do not contain an error message.
if(marketCheck.ok) marketCheck.msg;
// @ts-expect-error Address normalization returns a string.
const numeric: number = binding.resolvePfPredictAccountAddress();
// @ts-expect-error Pure guard checks are synchronous.
const asynchronous: Promise<bindingEntry.PfAccountBindingResult> = binding.assertSignedOrderMatchesPredictAccount(raw,raw);
void [bindingBoundary,reverseBinding,marketBoundary,reverseMarket,loaded,address,accountCheck,marketCheck,numeric,asynchronous];
