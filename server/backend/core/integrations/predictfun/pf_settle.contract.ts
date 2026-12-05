import type * as entry from './pf_settle.js';
import * as native from './pf_settlement_calculations.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const truncated: number = native.truncateShareUsdt(raw);
const outcome: entry.PfMarketOutcome | null = native.resolvePfMarketOutcome({status:raw,outcomes:raw},raw);
const payout: number = native.resolvePfWinPayoutUsdt({stakeUsdt:raw,shares:raw,bookPrice:raw});
const result: entry.PfSettlementResult = native.computePfSettlement(raw,raw,'win');
if(result.status==='lose'){const cash: 0 = result.balanceDelta; const lossPayout: 0 = result.payout;void [cash,lossPayout];}
// @ts-expect-error Outcome may be unavailable for unresolved markets.
const certain: entry.PfMarketOutcome = native.resolvePfMarketOutcome({status:raw},raw);
// @ts-expect-error Domain callers must supply a recognized settlement result.
native.computePfSettlement(raw,raw,'pending');
// @ts-expect-error Truncated shares remain numeric.
const serialized: string = native.truncateShareUsdt(raw);
// @ts-expect-error Losing outcomes never add a cash payout.
const invalidLoss: entry.PfSettlementResult = {status:'lose',money:-1,balanceDelta:1,payout:1};
// @ts-expect-error Settlement computation is synchronous.
const asynchronous: Promise<entry.PfSettlementResult> = native.computePfSettlement(raw,raw,'lose');
void [boundary,reverse,truncated,outcome,payout,result,certain,serialized,invalidLoss,asynchronous];
