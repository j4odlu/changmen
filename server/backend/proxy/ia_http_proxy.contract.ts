import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./ia_http_proxy.js";
import * as native from "./ia_http_relay.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const handled: Promise<boolean> = native.tryIaHttpProxy(request, response);
// @ts-expect-error Route handling returns a boolean rather than an upstream payload.
const payload: Promise<string> = handled;
// @ts-expect-error POST forwarding requires a real request stream, not just URL metadata.
native.tryIaHttpProxy({ url: "/esport/ia/proxy", method: "POST" }, response);
// @ts-expect-error Proxy responses must support the Node HTTP response interface.
native.tryIaHttpProxy(request, {});
void [boundary, reverse, handled, payload];
