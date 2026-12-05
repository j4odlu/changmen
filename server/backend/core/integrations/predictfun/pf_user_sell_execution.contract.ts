import {executePfUserSignedSell} from './pf_user_sell_execution.ts';
import type {PfUserSellResult} from './pf_user_sell_execution.ts';
const pending: Promise<PfUserSellResult> = executePfUserSignedSell({playerId: 7, userId: 'owner', jwt: 'jwt'});
declare const result: Awaited<typeof pending>;
const proceeds: number = result.proceedsUsdt;
const shares: number | undefined = result.shares;
const scope: unknown = result.playerId;
// @ts-expect-error Execution remains asynchronous.
const immediate: PfUserSellResult = executePfUserSignedSell({});
// @ts-expect-error Raw caller scope is not coerced by execution.
const numericScope: number = result.playerId;
void [pending, proceeds, shares, scope, immediate, numericScope];
