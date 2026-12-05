import { polymarketMarketAssetIds, polymarketGammaMarketAssetIds, polymarketMarketHasAsset, polymarketMarketAssetForOutcome, polymarketOfficialWinner, mergePolymarketClobMarket, polymarketConditionsAgree } from "@changmen/shared/pm_market_assets";
import { parseJsonArray, normalizeConditionId, gammaTokenIds, polymarketShareCount, polymarketBuyStakeUsdc, resolvePolymarketOfficialWinningAssetId, findPolymarketWinnerIndex, resolvePolymarketSettlement, isPolymarketMarketResolved, resolvePolymarketWinningAssetId, computePolymarketSettlement, computePolymarketSettlementFromOrderRaw } from "./settlement_calculations.ts";
import type { PolymarketSettlementMarket } from "@changmen/shared/pm_settlement";
import type { PolymarketSettlementTrade } from "./settlement_calculations.ts";

export interface SettlementMarketMetadata extends PolymarketSettlementMarket {
  question?: unknown;
  title?: unknown;
  slug?: unknown;
  market?: unknown;
  id?: unknown;
}

interface GammaMarketsEnvelope {
  markets?: unknown;
  data?: unknown;
}

export function unwrapGammaMarkets(data?: unknown): SettlementMarketMetadata[] {
  if (Array.isArray(data))
    return data;
  if (data && typeof data === "object") {
    if (Array.isArray((data as GammaMarketsEnvelope).markets))
      return (data as GammaMarketsEnvelope).markets as SettlementMarketMetadata[];
    if (Array.isArray((data as GammaMarketsEnvelope).data))
      return (data as GammaMarketsEnvelope).data as SettlementMarketMetadata[];
  }
  return [];
}

function marketConditionId(market?: SettlementMarketMetadata | null): string {
  return normalizeConditionId(
    String(market?.condition_id ?? market?.conditionId ?? market?.market ?? market?.id ?? ""),
  );
}

function rememberGammaMarket<T extends SettlementMarketMetadata>(out: Map<string, T>, market: T | null | undefined): void {
  if (!polymarketGammaMarketAssetIds(market).length) return;
  rememberSettlementMarket(out, market);
}

export function rememberSettlementMarket<T extends SettlementMarketMetadata>(out: Map<string, T>, market: T | null | undefined): void {
  if (!polymarketMarketAssetIds(market).length) return;
  const key = marketConditionId(market);
  if (key)
    out.set(key, market!);
  for (const tokenId of gammaTokenIds(market)) {
    const tokenKey = normalizeConditionId(tokenId);
    if (tokenKey)
      out.set(`token:${tokenKey}`, market!);
  }
}

export function storeGammaMarkets<T extends SettlementMarketMetadata>(out: Map<string, T>, markets: Iterable<T | null | undefined>): void {
  for (const market of markets)
    rememberGammaMarket(out, market);
}

export function lookupGammaMarket<T>(marketMap: ReadonlyMap<string, T>, trade?: PolymarketSettlementTrade | null): T | undefined {
  const conditionKey = normalizeConditionId(String(trade?.market ?? ""));
  if (conditionKey && marketMap.has(conditionKey))
    return marketMap.get(conditionKey);
  const assetKey = normalizeConditionId(String(trade?.asset_id ?? trade?.assetId ?? ""));
  if (assetKey && marketMap.has(`token:${assetKey}`))
    return marketMap.get(`token:${assetKey}`);
  return undefined;
}

export function mapDbStatus(raw?: unknown): "Win" | "Lose" | "Return" | "None" {
  const s = String(raw || "").toLowerCase();
  if (s === "win")
    return "Win";
  if (s === "lose")
    return "Lose";
  if (s === "return")
    return "Return";
  return "None";
}

export function clobMarketToGammaShape<T extends SettlementMarketMetadata>(clob?: SettlementMarketMetadata | null, base?: T | null, expectedConditionId?: string): T | null {
  return mergePolymarketClobMarket(clob, base, expectedConditionId);
}

export function orderLabelsFromMarket(market?: SettlementMarketMetadata | null): { game: ""; match: string; bet: string } {
  const match = String(market?.question ?? market?.title ?? market?.slug ?? "").trim();
  let bet = "";
  const mapMatch = /\b(?:Map|Game)\s*(\d+)\s+Winner\b/i.exec(match);
  if (mapMatch)
    bet = `地图${mapMatch[1]}`;
  else if (/\b(?:Match|Series)\s+Winner\b/i.test(match) || /\(\s*BO\d/i.test(match))
    bet = "全场";
  return { game: "", match, bet };
}

export function isHexMatchFallback(match?: unknown): boolean {
  return /^0x[0-9a-f]{6,10}…$/i.test(String(match ?? "").trim());
}
