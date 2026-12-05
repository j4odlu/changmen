import {executePfSellInLock} from './pf_house_sell_execution.ts';
import type {PfHouseSellResult} from './pf_house_sell_execution.ts';
const pending: Promise<PfHouseSellResult> = executePfSellInLock({playerId: 7, userId: 'owner', buyOrderId: 'buy'});
declare const result: Awaited<typeof pending>;
const proceeds: number = result.proceedsUsdt;
const shares: number | undefined = result.shares;
const balance: unknown = result.balance;
// @ts-expect-error Execution remains asynchronous.
const immediate: PfHouseSellResult = executePfSellInLock({playerId: 7, userId: 'owner', buyOrderId: 'buy'});
// @ts-expect-error Existing opaque claim balance is not coerced by execution.
const numericBalance: number = result.balance;
// @ts-expect-error Existing input requires all three scope fields.
executePfSellInLock({playerId: 7});
void [pending, proceeds, shares, balance, immediate, numericBalance];
