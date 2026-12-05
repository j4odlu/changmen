import {isAllowedPolymarketUrl, pickPolymarketPolyHeaders, executePolymarketHttpRequest, PM_SUBMIT_ORDER_POST_TIMEOUT_MS} from './clob_http_proxy.ts';
import type {PmClobHttpResult} from './clob_http_proxy.ts';
const allowed: boolean = isAllowedPolymarketUrl('https://clob.polymarket.com');
const headers: Record<string, string> | null = pickPolymarketPolyHeaders({POLY_NONCE: 0});
const pending: Promise<PmClobHttpResult> = executePolymarketHttpRequest({url: 'https://clob.polymarket.com/time'});
const timeout: 20000 = PM_SUBMIT_ORDER_POST_TIMEOUT_MS;
declare const response: Awaited<typeof pending>;
const authMs: number = response.timing.authMs;
// @ts-expect-error HTTP execution remains asynchronous.
const immediate: PmClobHttpResult = executePolymarketHttpRequest({});
// @ts-expect-error Response body remains raw text.
const json: object = response.text;
void [allowed, headers, pending, timeout, response, authMs, immediate, json];
