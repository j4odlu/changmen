import type { SettlementMarketMetadata } from "./settlement_market_metadata.ts";

import { polymarketMarketAssetIds, polymarketGammaMarketAssetIds, polymarketMarketHasAsset, polymarketMarketAssetForOutcome, polymarketOfficialWinner, mergePolymarketClobMarket, polymarketConditionsAgree } from "@changmen/shared/pm_market_assets";

import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";

import { polymarketEqualSplitResolved, polymarketNeedsFinalResolution, polymarketWithFinalResolution, polymarketEqualSplitAmounts } from "@changmen/shared/pm_settlement";

import { fetchClobMarketByConditionId } from "./clob_l2.js";

import { parseJsonArray, normalizeConditionId, gammaTokenIds, polymarketShareCount, polymarketBuyStakeUsdc, resolvePolymarketOfficialWinningAssetId, findPolymarketWinnerIndex, resolvePolymarketSettlement, isPolymarketMarketResolved, resolvePolymarketWinningAssetId, computePolymarketSettlement, computePolymarketSettlementFromOrderRaw } from "./settlement_calculations.ts";

import { unwrapGammaMarkets, rememberSettlementMarket, storeGammaMarkets, lookupGammaMarket, mapDbStatus, clobMarketToGammaShape, orderLabelsFromMarket, isHexMatchFallback } from "./settlement_market_metadata.ts";

const POLYMARKET_GAMMA_API = "https://gamma-api.polymarket.com";

const WINNER_PRICE_MIN = 0.99;

async function fetchGammaJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok)
    throw new Error(`Gamma ${res.status} ${url}`);
  return res.json();
}

async function fetchGammaMarketsChunk(params: URLSearchParams): Promise<SettlementMarketMetadata[]> {
  let data: unknown;
  try {
    data = await fetchGammaJson(`${POLYMARKET_GAMMA_API}/markets/keyset?${params.toString()}`);
  }
  catch {
    data = await fetchGammaJson(`${POLYMARKET_GAMMA_API}/markets?${params.toString()}`);
  }
  return unwrapGammaMarkets(data);
}

export async function fetchGammaMarketsByConditionIds(ids: readonly unknown[], tokenIds: readonly unknown[] = []): Promise<Map<string, SettlementMarketMetadata>> {
  const out = new Map<string, SettlementMarketMetadata>();
  const unique = [...new Set(ids.map(id => normalizeConditionId(id)).filter(Boolean))];
  const uniqueTokens = [...new Set(tokenIds.map(id => String(id ?? "").trim()).filter(Boolean))];

  const chunkSize = 20;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize);
    const params = new URLSearchParams({ limit: String(chunk.length), closed: "any" });
    for (const id of chunk)
      params.append("condition_ids", id);
    storeGammaMarkets(out, await fetchGammaMarketsChunk(params));
  }

  for (let i = 0; i < uniqueTokens.length; i += chunkSize) {
    const chunk = uniqueTokens.slice(i, i + chunkSize);
    const params = new URLSearchParams({ limit: String(chunk.length), closed: "any" });
    for (const id of chunk)
      params.append("clob_token_ids", id);
    storeGammaMarkets(out, await fetchGammaMarketsChunk(params));
  }

  const unresolvedPositions = uniqueTokens.filter(id => /^\d+$/.test(id) && !out.has(`token:${normalizeConditionId(id)}`));
  for (let i = 0; i < unresolvedPositions.length; i += chunkSize) {
    const chunk = unresolvedPositions.slice(i, i + chunkSize);
    const params = new URLSearchParams({ limit: String(chunk.length), closed: "any" });
    for (const id of chunk) params.append("position_ids", id);
    storeGammaMarkets(out, await fetchGammaMarketsChunk(params));
  }

  for (const id of unique) {
    if (out.has(id))
      continue;
    try {
      const params = new URLSearchParams({ limit: "1", condition_ids: id, closed: "any" });
      storeGammaMarkets(out, await fetchGammaMarketsChunk(params));
    }
    catch { /* skip */ }
  }

  for (const tokenId of uniqueTokens) {
    if (out.has(`token:${normalizeConditionId(tokenId)}`))
      continue;
    try {
      const params = new URLSearchParams({ limit: "1", clob_token_ids: tokenId, closed: "any" });
      storeGammaMarkets(out, await fetchGammaMarketsChunk(params));
    }
    catch { /* skip */ }
  }
  return out;
}

export async function enrichMarketsFromClob<T extends SettlementMarketMetadata>(marketMap: Map<string, T>, conditionIds: readonly unknown[], gateway?: unknown): Promise<Map<string, T>> {
  for (const rawId of conditionIds) {
    const id = normalizeConditionId(rawId);
    if (!id)
      continue;
    const clob = await fetchClobMarketByConditionId(id, gateway);
    const shaped = clobMarketToGammaShape(clob, marketMap.get(id), id);
    if (shaped)
      rememberSettlementMarket(marketMap, shaped);
  }
  const pending = [...new Set(conditionIds.map(normalizeConditionId))].filter(id => polymarketNeedsFinalResolution(marketMap.get(id)));
  for (let i = 0; i < pending.length; i += 20) {
    try {
      const rows = await fetchGammaJson(`https://data-api.polymarket.com/v2/resolutions?${new URLSearchParams({ condition: pending.slice(i, i + 20).join(",") })}`);
      for (const id of pending.slice(i, i + 20)) {
        const market = marketMap.get(id);
        const enriched = polymarketWithFinalResolution(market!, (rows as { data?: unknown } | null | undefined)?.data);
        if (enriched !== market) rememberSettlementMarket(marketMap, enriched);
      }
    }
    catch { /* Missing finality is unknown; preserve the last known order, never assume a 0.5 payout. */ }
  }
  return marketMap;
}
