import type * as entry from './pf_player_account.js';
import {publishPfBalance, publishPfBalanceKnown} from './pf_balance_publication.ts';
import type {PfBalancePublicationResult} from './pf_balance_publication.ts';
const legacy: typeof entry.publishPfBalance = publishPfBalance;
const known: typeof entry.publishPfBalanceKnown = publishPfBalanceKnown;
const publication: Promise<PfBalancePublicationResult> = publishPfBalanceKnown('7', {owner: 'raw'}, 5);
declare const result: PfBalancePublicationResult;
if (result.ok) {
 const balance: number = result.info.balance;
 // @ts-expect-error Credentials remain absent from balance responses.
 result.info.token;
 void balance;
} else {
 const message: string = result.msg;
 // @ts-expect-error Failure results do not expose balance info.
 result.info;
 void message;
}
// @ts-expect-error Publication remains asynchronous.
const immediate: PfBalancePublicationResult = publishPfBalanceKnown();
void [legacy, known, publication, immediate];
