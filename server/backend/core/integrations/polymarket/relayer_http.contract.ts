import type { IncomingMessage, ServerResponse } from "node:http";
import type * as entry from "./relayer_http.js";
import * as native from "./relayer_http_routes.ts";
import { getPolymarketRelayerPublicStatus, signPolymarketRelayerRequest } from "./relayer_sign.js";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
declare const req: IncomingMessage;
declare const res: ServerResponse;
const handled: Promise<true> = native.handlePolymarketRelayerSign(req, res, async request => ({ method: request.method, path: "/synthetic" }));
const syncReader: Promise<true> = native.handlePolymarketRelayerSign(req, res, () => "raw body");
const status: Promise<true> = native.handlePolymarketRelayerStatus(req, res);
const publicStatus = getPolymarketRelayerPublicStatus();
const mode: "relayer_api_key" | "builder_hmac" | null = publicStatus.authMode;
async function resultContract() {
  const result = await signPolymarketRelayerRequest({ method: "POST", path: "/synthetic" });
  if (result.ok) { const headers: Record<string, string> = result.headers; void headers; }
  else { const msg: string = result.msg; void msg; }
}
// @ts-expect-error The request reader remains required for signing routes.
native.handlePolymarketRelayerSign(req, res);
// @ts-expect-error Routes return an asynchronous handled flag.
const synchronous: true = native.handlePolymarketRelayerStatus(req, res);
// @ts-expect-error The HTTP response is required.
native.handlePolymarketRelayerStatus(req);
void [boundary, reverse, handled, syncReader, status, mode, resultContract, synchronous];
