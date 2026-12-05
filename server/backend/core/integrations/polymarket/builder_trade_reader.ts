import { createPolymarketBuilderHeaders } from "./relayer_sign_unified.js";
import { loadPolymarketBuilderCreds } from "./relayer_config.js";
import { resolvePolymarketBuilderCode } from "./builder_code.js";
import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";
import { amountToNumber, normalizeBuilderTrade, summarizeBuilderTrades } from "./builder_trade_projection.ts";
import type { BuilderTradeRaw, BuilderTradeRow, BuilderTradeSummary } from "./builder_trade_projection.ts";
import type { PolymarketBuilderCredentials } from "./relayer_config.js";

export interface BuilderTradesPageOptions {
  builderCode?: string;
  afterSec?: unknown;
  beforeSec?: unknown;
  market?: string;
  maxPages?: unknown;
  nextCursor?: string | null;
}

export interface BuilderTradesReadOptions {
  afterSec?: unknown;
  beforeSec?: unknown;
  maxPages?: unknown;
  maxTrades?: unknown;
}

export interface BuilderTradesPage {
  data?: unknown;
  next_cursor?: string | null;
}

export interface BuilderTradesResult {
  trades: BuilderTradeRow[];
  summary: BuilderTradeSummary;
  pagesFetched: number;
  nextCursor: string | null;
  hasMore: boolean;
}

const CLOB_HOST = String(process.env.POLYMARKET_CLOB_API || "https://clob.polymarket.com").replace(/\/+$/, "");

const NO_MORE_CURSOR = "LTE=";

function requireBuilderCreds(): PolymarketBuilderCredentials {
  const creds = loadPolymarketBuilderCreds();
  if (!creds)
    throw new Error("未配置 POLY_BUILDER_API_KEY/SECRET/PASSPHRASE，无法查询 Builder 成交");
  return creds;
}

function causeText(err: unknown): string {
  const cause = err && typeof err === "object" ? (err as { cause?: unknown }).cause : null;
  if (!cause)
    return "";
  if (cause instanceof Error) {
    const code = (cause as Error & { code?: unknown }).code ? String((cause as Error & { code?: unknown }).code) : "";
    if (code && cause.message)
      return `${code}: ${cause.message}`;
    return cause.message || code;
  }
  return String(cause);
}

export function describeBuilderTradesFetchError(err: unknown, url = CLOB_HOST): string {
  const raw = err instanceof Error ? err.message : String(err ?? "unknown");
  if (raw.startsWith("Polymarket builder/trades ") || raw.includes("未配置 POLY_BUILDER"))
    return raw;
  const cause = causeText(err);
  const detail = cause && !raw.includes(cause) ? `${raw} (${cause})` : raw;
  const unreachable = /fetch failed|Failed to fetch|Connect Timeout|ECONNRESET|ENOTFOUND|ECONNREFUSED|UND_ERR|ETIMEDOUT|cert|TLS|network/i.test(`${detail} ${cause}`);
  const hint = unreachable
    ? "本机 Node 直连 clob.polymarket.com 失败（国内常见）。归因成交须由能出海的机器去拉：改 UI 用 Vite remote（VITE_API_PROXY 指香港 VPS）；本机全栈请给 backend 配 HTTPS_PROXY。"
    : "";
  return `Polymarket builder/trades 请求失败（${url}）：${detail}${hint ? `。${hint}` : ""}`;
}

export async function fetchBuilderTradesPage(opts: BuilderTradesPageOptions = {}): Promise<BuilderTradesPage> {
  const builderCode = opts.builderCode || resolvePolymarketBuilderCode();
  const params = new URLSearchParams({ builder_code: builderCode });
  if (opts.afterSec != null && Number.isFinite(Number(opts.afterSec)))
    params.set("after", String(Math.floor(Number(opts.afterSec))));
  if (opts.beforeSec != null && Number.isFinite(Number(opts.beforeSec)))
    params.set("before", String(Math.floor(Number(opts.beforeSec))));
  if (opts.market)
    params.set("market", opts.market);
  if (opts.nextCursor)
    params.set("next_cursor", opts.nextCursor);

  const reqPath = `/builder/trades?${params.toString()}`;
  const headers = await createPolymarketBuilderHeaders(requireBuilderCreds(), "GET", reqPath);
  const url = `${CLOB_HOST}${reqPath}`;

  try {
    const res = await fetch(url, {
      headers: { ...headers, Accept: "application/json" },
      signal: AbortSignal.timeout(Number(process.env.POLY_BUILDER_TRADES_TIMEOUT_MS || 30000)),
    });
    const text = await res.text();
    if (!res.ok) {
      let detail = text.slice(0, 400);
      try {
        detail = (JSON.parse(text) as { error?: string } | null)?.error || detail;
      }
      catch { /* ignore */ }
      throw new Error(`Polymarket builder/trades ${res.status}: ${detail}`);
    }
    return JSON.parse(text) as BuilderTradesPage;
  }
  catch (err) {
    if (err instanceof Error && /^Polymarket builder\/trades \d/.test(err.message))
      throw err;
    throw new Error(describeBuilderTradesFetchError(err, url));
  }
}

export async function fetchAllBuilderTrades(opts: BuilderTradesReadOptions = {}): Promise<BuilderTradesResult> {
  const maxPages = Math.min(Math.max(Number(opts.maxPages) || 5, 1), 20);
  const maxTrades = Math.min(Math.max(Number(opts.maxTrades) || 5000, 1), 5000);
  const all: BuilderTradeRow[] = [];
  let nextCursor: string | null | undefined;
  let pages = 0;
  let lastResponse: BuilderTradesPage | undefined;
  let hitTradeLimit = false;

  while (pages < maxPages && all.length < maxTrades) {
    lastResponse = await fetchBuilderTradesPage({
      afterSec: opts.afterSec,
      beforeSec: opts.beforeSec,
      nextCursor,
    });
    const batch: (BuilderTradeRaw | null | undefined)[] = Array.isArray(lastResponse?.data) ? lastResponse.data : [];
    const remaining = maxTrades - all.length;
    const normalized = batch.map(normalizeBuilderTrade);
    all.push(...normalized.slice(0, remaining));
    hitTradeLimit = normalized.length > remaining;
    pages += 1;
    nextCursor = lastResponse?.next_cursor;
    if (!nextCursor || nextCursor === NO_MORE_CURSOR || batch.length === 0)
      break;
  }

  return {
    trades: all,
    summary: summarizeBuilderTrades(all),
    pagesFetched: pages,
    nextCursor: lastResponse?.next_cursor ?? null,
    hasMore: hitTradeLimit
      || Boolean(lastResponse?.next_cursor && lastResponse.next_cursor !== NO_MORE_CURSOR),
  };
}
