import type * as entry from './pf_api.js';
import * as native from './pf_http_transport.ts';
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const raw: unknown;
const headers: Record<string, unknown> = native.predictFunApiHeaders(raw);
const requests: Promise<unknown>[] = [native.predictFunGet(raw), native.predictFunGetAuth(raw, raw), native.predictFunPost(raw, raw, raw), native.fetchPredictMarket(raw), native.fetchPredictOrderbook(raw)];
// @ts-expect-error HTTP results have no validated payload schema.
const assumed: Promise<{data: {id: number}}> = native.fetchPredictMarket(raw);
// @ts-expect-error Parsed HTTP responses are asynchronous.
const synchronous: string = native.predictFunGet(raw);
// @ts-expect-error Raw extra header values are not necessarily strings.
const strings: Record<string, string> = native.predictFunApiHeaders(raw);
void [boundary, reverse, headers, requests, assumed, synchronous, strings];
