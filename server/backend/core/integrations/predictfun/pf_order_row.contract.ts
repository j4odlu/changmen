import type * as entry from './pf_order_row.js';
import * as native from './pf_order_row_fields.ts';
import { summarizePfOrders, roundUsdt, balanceAfterStake, assertPfAvailableBalance } from './pf_ledger.js';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const key: string = native.rdsOrderKey(raw);
const status: unknown = native.rdsOrderStatus(raw);
const stake: number = native.rdsBetMoney(raw);
const hash: string = native.rdsPfHash(raw);
const api: string = native.rdsPfApiOrderId(raw);
const refunded: boolean = native.rdsAlreadyRefunded(raw);
const mapped: entry.PfOrderMapInput = native.rdsToMapInput(raw);
const list = [{ orderId: 'synthetic', marker: 12 }] as const;
const found: typeof list[number] | null = native.findPfOrderInList(list, 'synthetic');
const summary: import('./pf_ledger.js').PfOrderSummary = summarizePfOrders(list);
const rounded: number = roundUsdt(null);
const balance: number = balanceAfterStake('100', '12');
const available = assertPfAvailableBalance('100', '12', { label: null });
if (available.ok) { const known: number = available.balance; void known; }
else { const message: string = available.msg; void message; }
// @ts-expect-error Raw status fields are not normalized to strings by the row reader.
const normalized: string = native.rdsOrderStatus(raw);
// @ts-expect-error Projection preserves raw odds rather than coercing them to numbers.
const numericOdds: number = mapped.odds;
// @ts-expect-error Lookup can fail and retains the original row shape when it succeeds.
const required: typeof list[number] = native.findPfOrderInList(list, 'missing');
// @ts-expect-error A typed lookup requires a list rather than a malformed truthy object.
native.findPfOrderInList({}, 'synthetic');
void [boundary, reverse, key, status, stake, hash, api, refunded, mapped, found, summary, rounded, balance, normalized, numericOdds, required];
