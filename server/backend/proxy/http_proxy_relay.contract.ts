import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./http_proxy_relay.js";
import * as native from "./http_proxy_relay_service.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const path: "/esport/http-relay" = native.RELAY_PATH;
const handled: Promise<boolean> = native.tryHttpProxyRelay(request, response, "http://127.0.0.1:3700");
// @ts-expect-error Route handling returns a boolean rather than an upstream payload.
const payload: Promise<string> = handled;
// @ts-expect-error Request streams require the Node HTTP request interface.
native.tryHttpProxyRelay({ url: path, headers: {} }, response, "http://127.0.0.1:3700");
// @ts-expect-error Relay responses require the Node HTTP response interface.
native.tryHttpProxyRelay(request, {}, "http://127.0.0.1:3700");
// @ts-expect-error A string base origin is required for relative relay targets.
native.tryHttpProxyRelay(request, response, null);
void [boundary, reverse, path, handled, payload];
