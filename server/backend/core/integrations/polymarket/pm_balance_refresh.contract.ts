import {handleRefreshPmBalance} from './pm_balance_refresh.ts';
import type {PmBalanceRefreshResult} from './pm_balance_refresh.ts';
const pending: Promise<PmBalanceRefreshResult> = handleRefreshPmBalance({playerId:47},'user');
declare const result: PmBalanceRefreshResult;
if(result.ok){const raw: unknown=result.info.balance;void raw;}else{const message: string=result.msg;void message;}
// @ts-expect-error Balance refresh remains asynchronous.
const immediate: PmBalanceRefreshResult = handleRefreshPmBalance({});
// @ts-expect-error Request body is still required.
handleRefreshPmBalance(null,'user');
// @ts-expect-error Synchronized row values remain raw at this boundary.
const amount: number = result.ok ? result.info.balance : 0;
void [pending,immediate,amount];
