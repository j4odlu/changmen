import {fetchPolymarketCollateralBalance} from './collateral_balance.ts';
import type {PmCollateralAccount, PmCollateralBalance} from './collateral_balance.ts';
declare const account: PmCollateralAccount;
const result: Promise<PmCollateralBalance | null> = fetchPolymarketCollateralBalance(account);
const absent: Promise<PmCollateralBalance | null> = fetchPolymarketCollateralBalance();
declare const balance: PmCollateralBalance;
const amount: number = balance.balance;
const currency: 'USDT' = balance.currency;
// @ts-expect-error Balance reads remain asynchronous.
const immediate: PmCollateralBalance | null = fetchPolymarketCollateralBalance(account);
// @ts-expect-error Currency label remains the existing literal.
const otherCurrency: 'USDC' = balance.currency;
// @ts-expect-error Response amount is numeric.
const stringAmount: string = balance.balance;
void [result, absent, amount, currency, immediate, otherCurrency, stringAmount];
