import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./ray_http_proxy.js";
import * as native from "./ray_http_relay.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: IncomingMessage;
declare const response: ServerResponse;
const handled: Promise<boolean> = native.tryRayHttpProxy(request, response);
// @ts-expect-error Route handling returns a boolean rather than an upstream payload.
const payload: Promise<string> = handled;
// @ts-expect-error Proxy handling requires the Node HTTP request interface.
native.tryRayHttpProxy({ url: "/esport/ray/proxy", method: "GET" }, response);
// @ts-expect-error Proxy responses must support the Node HTTP response interface.
native.tryRayHttpProxy(request, {});
void [boundary, reverse, handled, payload];

const credentials = native.resolveRayCredentials();
const gateway: string = credentials.gateway;
const token: string = credentials.token;
const origin: string | undefined = credentials.origin;
// @ts-expect-error An absent environment origin remains undefined.
const requiredOrigin: string = credentials.origin;
// @ts-expect-error Credential resolution accepts no account or request argument.
native.resolveRayCredentials({ account: "synthetic" });
void [gateway, token, origin, requiredOrigin];
