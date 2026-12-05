export interface PmClobTokenConfig extends Record<string, unknown> {walletAddress?: unknown; address?: unknown; funder?: unknown; funderAddress?: unknown; polyHeaders?: unknown; apiCreds?: Record<string, unknown> | null}
export interface PmClobMakerLeg {maker_address?: unknown; owner?: unknown}
export interface PmClobTradeOwner {owner?: unknown}
export interface PmClobL2Headers extends Record<string, unknown> {POLY_ADDRESS: unknown; POLY_SIGNATURE: string; POLY_TIMESTAMP: string; POLY_API_KEY: unknown; POLY_PASSPHRASE: unknown; Accept: string; 'User-Agent': string; Connection: string}
import crypto from "node:crypto";

function parseJsonObject(text?: string): PmClobTokenConfig | undefined {
  if (!text)
    return undefined;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : undefined;
  }
  catch {
    return undefined;
  }
}

function decodeBase64Utf8(text: string): string | undefined {
  try {
    return Buffer.from(text, "base64").toString("utf8");
  }
  catch {
    return undefined;
  }
}

export function parsePolymarketTokenConfig(raw?: unknown): PmClobTokenConfig {
  const text = String(raw ?? "").trim();
  if (!text)
    return {};
  const direct = parseJsonObject(text);
  if (direct)
    return direct;
  const decoded = decodeBase64Utf8(text);
  return parseJsonObject(decoded) ?? {};
}

function headerValue(headers: unknown, name: string): string {
  if (!headers)
    return "";
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers as object)) {
    if (key.toLowerCase() === lower && value != null)
      return String(value);
  }
  return "";
}

export function resolvePolymarketApiCreds(config?: PmClobTokenConfig | null) {
  const headers = config?.polyHeaders;
  const api = config?.apiCreds ?? {};
  return {
    address: config?.walletAddress || config?.address || headerValue(headers, "POLY_ADDRESS"),
    apiKey: api.apiKey || api.key || api.api_key
      || config?.apiKey || config?.key || config?.api_key
      || headerValue(headers, "POLY_API_KEY"),
    secret: api.secret || api.apiSecret || api.api_secret
      || config?.secret || config?.apiSecret || config?.api_secret,
    passphrase: api.passphrase || config?.passphrase || headerValue(headers, "POLY_PASSPHRASE"),
  };
}

function normalizeEthAddress(raw?: unknown): string {
  const s = String(raw ?? "").trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(s) ? s : "";
}

/** token 内 wallet / funder 等，用于过滤 MAKER 撮合里的 maker_orders */
export function collectPolymarketUserAddresses(config?: PmClobTokenConfig | null): Set<string> {
  const out = new Set<string>();
  for (const raw of [
    config?.walletAddress,
    config?.address,
    config?.funder,
    config?.funderAddress,
    headerValue(config?.polyHeaders, "POLY_ADDRESS"),
  ]) {
    const n = normalizeEthAddress(raw);
    if (n)
      out.add(n);
  }
  return out;
}

export function isUserMakerOrderLeg(mo?: PmClobMakerLeg | null, trade?: PmClobTradeOwner | null, userAddresses?: ReadonlySet<string> | null): boolean {
  if (!userAddresses || userAddresses.size === 0)
    return true;

  const moMaker = normalizeEthAddress(mo?.maker_address);
  if (moMaker)
    return userAddresses.has(moMaker);

  const moOwner = String(mo?.owner ?? "").trim();
  const tradeOwner = String(trade?.owner ?? "").trim();
  if (moOwner && tradeOwner)
    return moOwner === tradeOwner;

  return false;
}

function base64UrlToBuffer(value: unknown): Buffer {
  const normalized = String(value).replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Buffer.from(padded, "base64");
}

function hmacSha256Base64Url(secret: unknown, message: string): string {
  const sig = crypto.createHmac("sha256", base64UrlToBuffer(secret))
    .update(message)
    .digest("base64");
  return sig.replace(/\+/g, "-").replace(/\//g, "_");
}

export function buildPolymarketL2Headers(address: unknown, apiKey: unknown, secret: unknown, passphrase: unknown, method: string, requestPath: string, body = "", timestampOverride?: unknown): PmClobL2Headers {
  const timestamp = String(timestampOverride ?? Math.floor(Date.now() / 1000));
  const signature = hmacSha256Base64Url(secret, timestamp + method + requestPath + body);
  const headers: PmClobL2Headers = {
    POLY_ADDRESS: address,
    POLY_SIGNATURE: signature,
    POLY_TIMESTAMP: timestamp,
    POLY_API_KEY: apiKey,
    POLY_PASSPHRASE: passphrase,
    Accept: "*/*",
    "User-Agent": "@polymarket/clob-client",
    Connection: "keep-alive",
  };
  if (["POST", "DELETE", "PUT", "PATCH"].includes(String(method || "GET").toUpperCase()))
    headers["Content-Type"] = "application/json";
  return headers;
}

export function buildPolymarketL2HeadersFromToken(token: unknown, method: string, requestPath: string, body = "", timestampOverride?: unknown): PmClobL2Headers | null {
  const creds = resolvePolymarketApiCreds(parsePolymarketTokenConfig(token));
  if (!creds.address || !creds.apiKey || !creds.secret || !creds.passphrase)
    return null;
  return buildPolymarketL2Headers(
    creds.address,
    creds.apiKey,
    creds.secret,
    creds.passphrase,
    method,
    requestPath,
    body,
    timestampOverride,
  );
}
