export interface PmClientAccountRow extends Record<string, unknown> {accountId?: unknown; AccountId?: unknown; provider?: unknown; gateway?: unknown; token?: unknown}
export interface PmUpstreamResult {status?: unknown; text?: unknown}
export interface PmUpstreamError extends Error {status: unknown; rawText: unknown}
export interface PmReadFailureResult {ok: false; msg: string; upstreamStatus?: number}
interface PmClientErrorView {status?: unknown; rawText?: unknown}
interface PmHeartbeatPayload {heartbeat_id?: unknown; heartbeatId?: unknown}
const DEFAULT_CLOB = "https://clob.polymarket.com";

export function parseBodyField(raw?: unknown): unknown {
  if (raw == null || raw === "")
    return undefined;
  if (typeof raw === "object")
    return raw;
  const text = String(raw).trim();
  if (!text)
    return undefined;
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      return JSON.parse(text);
    }
    catch {
      return text;
    }
  }
  return text;
}

export function findPolymarketAccountRow(accounts: readonly PmClientAccountRow[], playerId?: unknown): PmClientAccountRow | null {
  const want = String(playerId).trim();
  if (!want)
    return null;
  return accounts.find((row) => {
    const id = String(row.accountId ?? row.AccountId ?? "").trim();
    const provider = String(row.provider ?? "").trim().toLowerCase();
    return id === want && provider === "polymarket";
  }) ?? null;
}

export function clobGateway(account?: PmClientAccountRow | null): string {
  return String(account?.gateway || DEFAULT_CLOB).replace(/\/+$/, "");
}

export function parseUpstreamJson(result: PmUpstreamResult): unknown {
  if ((result.status as number) >= 400) {
    const snippet = String(result.text || "").slice(0, 160) || `HTTP ${result.status}`;
    const err = new Error(snippet) as PmUpstreamError;
    err.status = result.status;
    err.rawText = result.text;
    throw err;
  }
  const text = String(result.text ?? "").trim();
  if (!text)
    return null;
  if (text.startsWith("{") || text.startsWith("["))
    return JSON.parse(text);
  return text;
}

/** [changmen 扩展] 私有读接口保留上游状态码，供客户端区分查空兜底与鉴权/服务错误。 */
export function pmReadFailure(err?: unknown): PmReadFailureResult {
  const status = Number((err as PmClientErrorView | null | undefined)?.status);
  return { ok: false, msg: err instanceof Error ? err.message : String(err),
    ...(Number.isInteger(status) && status >= 400 && status <= 599 ? { upstreamStatus: status } : {}) };
}

export function extractHeartbeatId(raw?: unknown): string {
  if (!raw || typeof raw !== "object")
    return "";
  const id = (raw as PmHeartbeatPayload).heartbeat_id ?? (raw as PmHeartbeatPayload).heartbeatId;
  return id == null ? "" : String(id);
}

export function extractHeartbeatIdFromError(err?: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const rawText = (err as PmClientErrorView | null | undefined)?.rawText;
  for (const source of [rawText, msg]) {
    if (!source)
      continue;
    const text = String(source);
    const jsonStart = text.indexOf("{");
    if (jsonStart >= 0) {
      try {
        const id = extractHeartbeatId(JSON.parse(text.slice(jsonStart)));
        if (id)
          return id;
      }
      catch { /* ignore */ }
    }
  }
  const m = msg.match(/heartbeat_id["']?\s*[:=]\s*["']?([A-Za-z0-9_-]+)/i);
  return m?.[1] ?? "";
}
