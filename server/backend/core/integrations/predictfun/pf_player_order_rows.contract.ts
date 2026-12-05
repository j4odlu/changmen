import type {OrderReadRow} from '../../account/order/dto.js';
import type * as entry from './pf_player_account.js';
import {mapPfOrderRows} from './pf_player_order_projection.ts';
declare const row: OrderReadRow;
const projected: entry.PfPlayerOrderRow[] = mapPfOrderRows(Object.freeze([row]));
const flag: true | undefined = projected[0]!.pfUserSigned;
const fee: 'SHARES' | 'COLLATERAL' | undefined = projected[0]!.pfFeeType;
const refunded: unknown = projected[0]!.pfRefundedAt;
declare const reader: typeof entry.loadPfOrdersStrict;
const loaded: Promise<entry.PfPlayerOrderRow[]> = reader('player','owner');
// @ts-expect-error Raw refund timestamps remain unvalidated.
const timestamp: number = projected[0]!.pfRefundedAt;
// @ts-expect-error The persisted self-sign flag is strictly true or absent.
const invalid: entry.PfPlayerOrderRow['pfUserSigned'] = false;
// @ts-expect-error Projection is synchronous.
const asynchronous: Promise<entry.PfPlayerOrderRow[]> = mapPfOrderRows([row]);
void [projected,flag,fee,refunded,loaded,timestamp,invalid,asynchronous];
