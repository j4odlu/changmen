import type * as entry from './pf_user_dto.js';
import * as native from './pf_user_projection.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const order: entry.PfUserVenueOrder | null = native.toUserPfVenueOrder(raw);
const orders: entry.PfUserVenueOrder[] = native.toUserPfVenueOrders(raw);
const balance: entry.PfUserBalanceInfo = native.toUserPfBalanceInfo({ accountId: '42', balance: '12.5' });
const submit: entry.PfUserSubmitOrderInfo = native.toUserPfSubmitOrderInfo({ orderId: 'synthetic' });
const get: entry.PfUserGetOrderInfo = native.toUserPfGetOrderInfo({ orderId: 'synthetic', order: raw });
const sell: entry.PfUserSubmitSellInfo = native.toUserPfSubmitSellInfo({ buyOrderId: 'synthetic' });
const primitive: number | entry.PfUserBalanceInfo = native.toUserPfBalanceInfo(12);
const unknownInput: unknown = native.toUserPfSubmitSellInfo(raw);
const amount: number = balance.balance;
const found: boolean = get.found;
// @ts-expect-error Private account credentials are outside the balance DTO.
balance.token;
// @ts-expect-error Venue DTOs expose no internal ledger recovery state.
orders[0]!.pfLedgerState;
// @ts-expect-error Closing is an internal state and is folded to open.
const internal: entry.PfUserVenueOrder = { pfSellState: 'closing' };
// @ts-expect-error Raw submit values are not normalized to numbers.
const numericPrice: number = submit.bookPrice;
// @ts-expect-error Official venue responses are outside the user get-order DTO.
get.official;
void [boundary, reverse, order, orders, balance, submit, get, sell, primitive, unknownInput, amount, found, internal, numericPrice];
