import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./ob_http_proxy.js";
import * as native from "./ob_http_relay.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const handled: Promise<boolean> = native.tryObHttpProxy(request, response);
// @ts-expect-error Route handling returns a boolean rather than an upstream payload.
const payload: Promise<string> = handled;
// @ts-expect-error Proxy handling requires the Node HTTP request interface.
native.tryObHttpProxy({ url: "/esport/ob/proxy", method: "GET" }, response);
// @ts-expect-error Proxy responses must support the Node HTTP response interface.
native.tryObHttpProxy(request, {});
void [boundary, reverse, handled, payload];
