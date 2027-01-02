import { polymarketMarketAssetIds, polymarketGammaMarketAssetIds, polymarketMarketHasAsset, polymarketMarketAssetForOutcome, polymarketOfficialWinner, mergePolymarketClobMarket, polymarketConditionsAgree } from "@changmen/shared/pm_market_assets";
import { polymarketDecimalAmount } from "@changmen/shared/pm_amounts";
import { polymarketSplitKind, polymarketSplitAmounts, polymarketFinalPayout } from "@changmen/shared/pm_settlement";
import type { PolymarketAssetMarket } from "@changmen/shared/pm_market_assets";
import type { PolymarketSettlementMarket } from "@changmen/shared/pm_settlement";

export interface PolymarketSettlementTrade {
  asset_id?: unknown;
  assetId?: unknown;
  outcome?: unknown;
  market?: unknown;
  size?: unknown;
  matched_amount?: unknown;
}

export interface PolymarketSettlementOrderRaw {
  pmTokenId?: unknown;
  pmConditionId?: unknown;
  pmShares?: unknown;
  pmAttributedSellShares?: unknown;
  pmSellState?: unknown;
  pmRealizedPnlUsdc?: unknown;
}

export type PolymarketSettlementResolution = {
  winningAssetId: string;
  kind: "official" | "price";
} | {
  winningAssetId: null;
  kind: "equal_split" | "split";
};

export interface PolymarketSettlementComputation {
  status: "none" | "win" | "lose" | "return";
  money: number;
  reward: number;
  kind?: "official" | "price" | "equal_split" | "split";
  pmMatchResult?: "equal_split" | "split";
}

const WINNER_PRICE_MIN = 0.99;

export function parseJsonArray(value?: unknown): string[] {
  if (Array.isArray(value))
    return value.map(String).filter(Boolean);
  if (typeof value !== "string")
    return [];
  const trimmed = value.trim();
  if (!trimmed)
    return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  }
  catch {
    return [];
  }
}

export function normalizeConditionId(id?: unknown): string {
  return String(id ?? "").trim().toLowerCase();
}

export function gammaTokenIds(market?: PolymarketAssetMarket | null): string[] {
  return polymarketMarketAssetIds(market);
}

export function polymarketShareCount(sizeRaw?: unknown): number {
  // GET /data/trades 的 size/matched_amount 是份数，绝不根据数量猜单位。
  return Math.max(0, polymarketDecimalAmount(sizeRaw));
}

export function polymarketBuyStakeUsdc(sizeRaw: unknown, price: number): number {
  const shares = polymarketShareCount(sizeRaw);
  if (shares <= 0 || !Number.isFinite(price) || price <= 0)
    return 0;
  return shares * price;
}

export function resolvePolymarketOfficialWinningAssetId(market?: PolymarketAssetMarket | null): string | null {
  return polymarketOfficialWinner(market).assetId;
}

export function findPolymarketWinnerIndex(prices: readonly number[]): number {
  if (prices.length < 2 || prices.some(price => !Number.isFinite(price) || price < 0 || price > 1))
    return -1;
  const winners = prices.flatMap((price, index) => price >= WINNER_PRICE_MIN ? [index] : []);
  return winners.length === 1 ? winners[0] : -1;
}

export function resolvePolymarketSettlement(market?: PolymarketSettlementMarket | null): PolymarketSettlementResolution | null {
  if (!market)
    return null;
  const split = polymarketSplitKind(market);
  if (split) return { winningAssetId: null, kind: split };
  const { assetId: official, ambiguous } = polymarketOfficialWinner(market);
  if (ambiguous) return null;
  if (official)
    return { winningAssetId: official, kind: "official" };
  const prices = parseJsonArray(market.outcomePrices ?? market.outcome_prices).map(Number);
  const ids = gammaTokenIds(market);
  if (prices.length !== ids.length || ids.some(id => !id.trim()) || new Set(ids).size !== ids.length)
    return null;
  const index = findPolymarketWinnerIndex(prices);
  const winningAssetId = index >= 0 ? ids[index]?.trim() : undefined;
  return winningAssetId ? { winningAssetId, kind: "price" } : null;
}

export function isPolymarketMarketResolved(market?: PolymarketSettlementMarket | null): boolean {
  return resolvePolymarketSettlement(market) != null;
}

export function resolvePolymarketWinningAssetId(market?: PolymarketSettlementMarket | null): string | null {
  return resolvePolymarketSettlement(market)?.winningAssetId ?? null;
}

function tradeHeldAssetId(trade: PolymarketSettlementTrade | null | undefined, market: PolymarketAssetMarket | null | undefined): string {
  const assetId = String(trade?.asset_id ?? trade?.assetId ?? "").trim();
  if (assetId)
    return assetId;
  return polymarketMarketAssetForOutcome(market, trade?.outcome);
}

export function computePolymarketSettlement(trade: PolymarketSettlementTrade | null | undefined, market: PolymarketSettlementMarket | null | undefined, stakeRaw: unknown): PolymarketSettlementComputation | null {
  const resolved = resolvePolymarketSettlement(market);
  if (!resolved)
    return { status: "none", money: 0, reward: 0 };

  const heldAssetId = tradeHeldAssetId(trade, market);
  if (!polymarketConditionsAgree(trade?.market, market?.conditionId, market?.condition_id)) return null;
  if (!polymarketMarketHasAsset(market, heldAssetId)
    || (resolved.winningAssetId && !polymarketMarketHasAsset(market, resolved.winningAssetId)))
    return null;

  const shares = polymarketShareCount(trade?.size ?? trade?.matched_amount);
  const stake = Number(stakeRaw);
  if (shares <= 0 || !Number.isFinite(stake) || stake <= 0)
    return null;

  if (resolved.kind === "equal_split" || resolved.kind === "split")
    return { ...polymarketSplitAmounts(polymarketFinalPayout(market, heldAssetId)!.price, shares, stake)!, pmMatchResult: resolved.kind, kind: resolved.kind };

  if (heldAssetId === resolved.winningAssetId) {
    const reward = Math.round(shares * 10000) / 10000;
    const money = Math.round((reward - stake) * 10000) / 10000;
    return { status: "win", reward, money, kind: resolved.kind };
  }
  return { status: "lose", reward: 0, money: -stake, kind: resolved.kind };
}

export function computePolymarketSettlementFromOrderRaw(raw: PolymarketSettlementOrderRaw | null | undefined, market: PolymarketSettlementMarket | null | undefined, stakeUsdc: unknown): PolymarketSettlementComputation | null {
  const resolved = resolvePolymarketSettlement(market);
  if (!resolved)
    return { status: "none", money: 0, reward: 0 };

  const heldAssetId = String(raw?.pmTokenId ?? "").trim();
  if (!polymarketConditionsAgree(raw?.pmConditionId, market?.conditionId, market?.condition_id)) return null;
  if (!polymarketMarketHasAsset(market, heldAssetId)
    || (resolved.winningAssetId && !polymarketMarketHasAsset(market, resolved.winningAssetId)))
    return null;

  const shares = Number(raw?.pmShares) || 0;
  const stake = Number(stakeUsdc);
  if (shares <= 0 || !Number.isFinite(stake) || stake <= 0)
    return null;

  if (resolved.kind === "equal_split" || resolved.kind === "split") {
    const attributed = Number(raw!.pmAttributedSellShares ?? 0);
    if (!Number.isFinite(attributed) || attributed < 0 || attributed > shares || raw!.pmSellState === "closed"
      || (attributed > 0 && shares - attributed <= 0.01)) return null;
    if (attributed > 0 && !Number.isFinite(raw!.pmRealizedPnlUsdc)) return null;
    const amounts = polymarketSplitAmounts(polymarketFinalPayout(market, heldAssetId)!.price, shares - attributed, stake, Number(raw!.pmRealizedPnlUsdc ?? 0));
    return amounts ? { ...amounts, pmMatchResult: resolved.kind, kind: resolved.kind } : null;
  }

  if (heldAssetId === resolved.winningAssetId) {
    const reward = Math.round(shares * 10000) / 10000;
    const money = Math.round((reward - stake) * 10000) / 10000;
    return { status: "win", reward, money, kind: resolved.kind };
  }
  return { status: "lose", reward: 0, money: -stake, kind: resolved.kind };
}
