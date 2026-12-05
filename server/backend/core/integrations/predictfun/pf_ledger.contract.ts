import type * as entry from './pf_ledger.js';
import * as native from './pf_ledger_calculations.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const summary: entry.PfOrderSummary = native.summarizePfOrders(raw);
const rounded: number = native.roundUsdt(raw);
const balance: number = native.balanceAfterStake(raw, '12.345');
const result: entry.PfAvailableBalanceResult = native.assertPfAvailableBalance(raw, '12', { label: false });
if (result.ok) { const knownBalance: number = result.balance; void knownBalance; }
else { const message: string = result.msg; const optionalBalance: number | undefined = result.balance; void [message, optionalBalance]; }
// @ts-expect-error Summary aggregates remain numeric.
const serializedStake: string = summary.openStake;
// @ts-expect-error There is no balance formula inside the order summary.
summary.balance;
// @ts-expect-error The preflight options require an object when explicitly provided.
native.assertPfAvailableBalance(10, 1, null);
// @ts-expect-error Results are immediate pure calculations.
const asynchronous: Promise<number> = native.balanceAfterStake(10, 1);
void [boundary, reverse, summary, rounded, balance, serializedStake, asynchronous];
