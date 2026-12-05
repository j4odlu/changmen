import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./pb_http_proxy.js";
import * as native from "./pb_http_relay.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const handled: Promise<boolean> = native.tryPbHttpProxy(request, response);
// @ts-expect-error Route handling returns a boolean rather than an upstream payload.
const payload: Promise<string> = handled;
// @ts-expect-error Proxy handling requires the Node HTTP request interface.
native.tryPbHttpProxy({ url: "/esport/pb/proxy", method: "GET" }, response);
// @ts-expect-error Proxy responses must support the Node HTTP response interface.
native.tryPbHttpProxy(request, {});
void [boundary, reverse, handled, payload];

declare const rawUrl: unknown;
const valid: boolean = native.isPbApiUrl(rawUrl);
const expression: RegExp = native.PB_PATH_RE;
// @ts-expect-error URL validation returns a boolean rather than a URL object.
const parsed: URL = native.isPbApiUrl(rawUrl);
// @ts-expect-error The exported path expression is a RegExp, not a string.
const source: string = native.PB_PATH_RE;
void [valid, expression, parsed, source];
