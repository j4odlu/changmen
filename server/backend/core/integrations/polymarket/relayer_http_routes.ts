import type { IncomingMessage, ServerResponse } from "node:http";
import type { RelayerBodyReader } from "./relayer_http.js";

import { requireHttpUser as requireAuthedUser } from "../../auth/http_identity.js";
import {
  getPolymarketRelayerPublicStatus,
  signPolymarketRelayerRequest,
} from "./relayer_sign.js";
import { getPolymarketRelayerUrl } from "./relayer_config.js";

/**
 * POST /api/polymarket/relayer/sign
 * Body JSON: { method, path, body?, timestamp? }
 * 供官方 ESM SDK 的 remoteBuilderSigning 调用。
 */
export async function handlePolymarketRelayerSign(req: IncomingMessage, res: ServerResponse, readJsonBody: RelayerBodyReader): Promise<true> {
  if (req.method !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "method not allowed" }));
    return true;
  }

  const auth = await requireAuthedUser(req);
  if (auth.error) {
    res.writeHead(auth.error.status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(auth.error.body));
    return true;
  }

  let payload: unknown;
  try {
    payload = await readJsonBody(req);
  }
  catch (err) {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: (err as { message?: unknown }).message || "invalid JSON body" }));
    return true;
  }

  const signed = await signPolymarketRelayerRequest(payload);
  if (!signed.ok) {
    res.writeHead(signed.msg.includes("未配置") ? 503 : 400, {
      "Content-Type": "application/json; charset=utf-8",
    });
    res.end(JSON.stringify({ error: signed.msg }));
    return true;
  }

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(signed.headers));
  return true;
}

/** GET /api/polymarket/relayer/status */
export async function handlePolymarketRelayerStatus(req: IncomingMessage, res: ServerResponse): Promise<true> {
  if (req.method !== "GET") {
    res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "method not allowed" }));
    return true;
  }

  const auth = await requireAuthedUser(req);
  if (auth.error) {
    res.writeHead(auth.error.status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(auth.error.body));
    return true;
  }

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({
    ...getPolymarketRelayerPublicStatus(),
    relayerUrl: getPolymarketRelayerUrl(),
  }));
  return true;
}
