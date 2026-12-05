import type * as entry from './pf_player_account.js';
import {applyPendingPfLedgerCredit, retryPendingPfLedgerCredits} from './pf_pending_credit.ts';
import type {PfPendingCreditResult} from './pf_pending_credit.ts';
const apply: typeof entry.applyPendingPfLedgerCredit = applyPendingPfLedgerCredit;
const retry: typeof entry.retryPendingPfLedgerCredits = retryPendingPfLedgerCredits;
const credit: Promise<PfPendingCreditResult> = applyPendingPfLedgerCredit('7', {owner: 'raw'}, {});
const total: Promise<{creditedCount: number; creditedUsdt: number}> = retryPendingPfLedgerCredits();
declare const result: PfPendingCreditResult;
if (result.ok) {
 const amount: number = result.amount;
 void amount;
}
if ('balance' in result) {
 const rawBalance: unknown = result.balance;
 // @ts-expect-error The original transaction total remains raw until publication converts it.
 const normalizedBalance: number = result.balance;
 void [rawBalance, normalizedBalance];
}
// @ts-expect-error A non-pending row may return without an amount.
const unconditionalAmount: number = result.amount;
// @ts-expect-error Claim orchestration remains asynchronous.
const immediate: PfPendingCreditResult = applyPendingPfLedgerCredit();
void [apply, retry, credit, total, unconditionalAmount, immediate];
