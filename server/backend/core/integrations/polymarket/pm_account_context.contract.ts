import {resolveOwnedPmAccount,syncAccountRowInKv} from './pm_account_context.ts';
import type {PmOwnedAccountResult} from './pm_account_context.ts';
const owned: Promise<PmOwnedAccountResult> = resolveOwnedPmAccount(47,'user');
const synced: Promise<Record<string, unknown> | null> = syncAccountRowInKv(47,{balance:1},'user');
declare const result: PmOwnedAccountResult;
if (result.ok) { const token: unknown = result.account.token; void token; }
else { const message: string = result.msg; void message; }
// @ts-expect-error Ownership resolution is asynchronous.
const immediate: PmOwnedAccountResult = resolveOwnedPmAccount();
// @ts-expect-error Cache synchronization can fail to find an account.
const guaranteed: Promise<Record<string, unknown>> = syncAccountRowInKv();
// @ts-expect-error Account rows are only accessible after success discrimination.
const assumedAccount = result.account;
void [owned,synced,immediate,guaranteed,assumedAccount];
