import {handlePfRefreshBalance, handlePfSettleOpenOrders} from './pf_client_balance.ts';
import type {PfClientSettlementResult} from './pf_client_balance.ts';
import type {PfBalancePublicationResult} from './pf_balance_publication.ts';
const refresh: Promise<PfBalancePublicationResult> = handlePfRefreshBalance({}, 'owner');
const settle: Promise<PfClientSettlementResult> = handlePfSettleOpenOrders({}, 'owner');
declare const result: PfClientSettlementResult;
if (result.ok) {
 const balance: number = result.info.balance;
 const settled: number = result.info.settled;
 const profit: number | undefined = result.info.totalProfit;
 const scope: unknown = result.info.playerId;
 void [balance, settled, profit, scope];
} else {
 const message: string = result.msg;
 void message;
}
// @ts-expect-error Balance refresh remains asynchronous.
const immediate: PfBalancePublicationResult = handlePfRefreshBalance();
// @ts-expect-error Active settlement can fail; callers must narrow the result.
const successOnly: Promise<{ok: true}> = handlePfSettleOpenOrders();
void [refresh, settle, immediate, successOnly];
