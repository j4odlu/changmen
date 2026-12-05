import type { HttpIdentityRequest } from "../core/auth/http_identity.js";
import type * as entry from "./pm_relay_l2.js";
import * as native from "./pm_relay_l2_service.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const request: HttpIdentityRequest;
declare const rawMethod: unknown;
declare const rawTarget: unknown;
const pending = native.resolvePmRelayL2Headers(request, { method: rawMethod, targetUrl: rawTarget, body: "synthetic body" });
const result = await pending;
if (result && "headers" in result) {
  const headers: Record<string, unknown> = result.headers;
  // @ts-expect-error Raw credential-derived header values retain their original types.
  const signature: string = result.headers.POLY_SIGNATURE;
  void [headers, signature];
}
if (result && "error" in result) {
  const status: number = result.error.status;
  const message: string = result.error.msg;
  void [status, message];
}
// @ts-expect-error A target option is required even if fetching its server time fails.
native.resolvePmRelayL2Headers(request, { method: "GET" });
// @ts-expect-error Request body text is prepared by the existing HTTP relay.
native.resolvePmRelayL2Headers(request, { targetUrl: rawTarget, body: Buffer.from("body") });
// @ts-expect-error Unified authentication requires a request with HTTP headers.
native.resolvePmRelayL2Headers({}, { targetUrl: rawTarget });
// @ts-expect-error Header resolution can return null or a structured failure.
const alwaysSigned: Promise<{ headers: Record<string, unknown> }> = pending;
void [boundary, reverse, alwaysSigned];
