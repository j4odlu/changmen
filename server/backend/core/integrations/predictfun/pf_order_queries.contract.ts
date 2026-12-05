import type * as entry from './pf_orders.js';
import * as native from './pf_order_queries.ts';
const boundary: Pick<typeof entry, 'fetchPredictOrderByHash' | 'fetchPredictOrdersList' | 'fetchHousePredictOrderByHash'> = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const single: Promise<unknown> = native.fetchPredictOrderByHash(raw, raw);
const list: Promise<unknown[]> = native.fetchPredictOrdersList({status:raw,first:raw,after:raw}, raw);
const house: Promise<unknown> = native.fetchHousePredictOrderByHash(raw);
// @ts-expect-error Individual upstream order payloads remain unvalidated.
const assumed: Promise<{status: string}> = native.fetchPredictOrderByHash(raw, raw);
// @ts-expect-error List data elements remain unvalidated.
const validated: Promise<{id: string}[]> = native.fetchPredictOrdersList();
// @ts-expect-error List options cannot be null.
native.fetchPredictOrdersList(null);
// @ts-expect-error The house query resolves its own platform JWT.
native.fetchHousePredictOrderByHash(raw, raw);
void [boundary,reverse,single,list,house,assumed,validated];
