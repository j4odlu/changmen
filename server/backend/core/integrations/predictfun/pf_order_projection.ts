import type {PfVenueOrderStatus, PfOfficialVenueStatus, PfOrderSettlement, PfOrderProjectionInput, PfProjectedVenueOrder} from './pf_orders.js';
type FeeView = {amountWei?: unknown; amount?: unknown};
type OfficialView = {status?: unknown; id?: unknown; hash?: unknown; marketId?: unknown; amountFilled?: unknown; order?: {hash?: unknown; tokenId?: unknown} | null; pfWalletFee?: unknown; fee?: unknown};

import { resolvePfOrderLabels, isBarePfItemLabel, extractPfMarketIdHint } from "./pf_order_labels.js";



/** 官方 OrderData 是否已挂上 wallet 手续费（卖出净额入账依赖） */
export function hasWalletFeeSignal(official?: unknown): boolean {
  const fee = (official as OfficialView)?.pfWalletFee
    ?? (official as OfficialView)?.fee
    ?? null;
  if (!fee || typeof fee !== "object")
    return false;
  const wei = String((fee as FeeView).amountWei ?? (fee as FeeView).amount ?? "").trim();
  return /^\d+$/.test(wei) && BigInt(wei) > 0n;
}

/** 官方状态 → VenueOrder.status */
export function mapPredictOfficialStatusToVenue(status?: unknown): PfOfficialVenueStatus {
  const s = String(status ?? "").trim().toUpperCase();
  if (s === "FILLED")
    return "none";
  if (s === "OPEN")
    return "pending";
  if (s === "CANCELLED" || s === "EXPIRED" || s === "INVALIDATED")
    return "reject";
  return "pending";
}


/** 官方状态 → 腿结算（POST 受理后确认） */
export function settlementFromPredictOfficialStatus(status?: unknown): PfOrderSettlement {
  const s = String(status ?? "").trim().toUpperCase();
  if (s === "FILLED")
    return "filled";
  if (s === "CANCELLED" || s === "EXPIRED" || s === "INVALIDATED")
    return "unfilled";
  return "timeout";
}


export function isPredictOfficialTerminal(status?: unknown): boolean {
  const s = String(status ?? "").trim().toUpperCase();
  return s === "FILLED"
    || s === "CANCELLED"
    || s === "EXPIRED"
    || s === "INVALIDATED";
}


export function extractPredictOrderHash(row?: unknown): string {
  if (!row || typeof row !== "object")
    return "";
  // 官方 Get-by-hash 须用 typed-data hash，勿把 API id 当 hash
  return String((row as OfficialView).order?.hash ?? (row as OfficialView).hash ?? "").trim();
}


export function extractPredictOrderId(row?: unknown): string {
  if (!row || typeof row !== "object")
    return "";
  return String((row as OfficialView).id ?? (row as OfficialView).order?.hash ?? "").trim();
}


/**
 * 将官方 OrderData + RDS 行合并为 VenueOrder 形状（供 Pf_GetOrders）
 * Match/Bet/Item 优先保留 RDS 可读文案（勿每次 sync 用 marketId/tokenId 盖掉）
 */
export function mapPredictOrderToVenueOrder(official?: unknown, rds: PfOrderProjectionInput = {}): PfProjectedVenueOrder {
  const hash = extractPredictOrderHash(official) || String(rds.orderId ?? rds.OrderID ?? "").trim();
  const apiId = extractPredictOrderId(official);
  const status = (official as OfficialView)?.status != null
    ? mapPredictOfficialStatusToVenue((official as OfficialView).status)
    : mapRdsStatusToVenue(rds.status ?? rds.Status);
  const odds = Number(rds.odds ?? rds.Odds) || 0;
  const betMoney = Number(rds.betMoney ?? rds.BetMoney) || 0;
  const createAt = Number(rds.createAt ?? rds.CreateAt) || Date.now();
  const storedToken = String(rds.pfTokenId ?? "").trim();
  const storedMarket = String(rds.pfMarketId ?? "").trim();
  const rdsMatch = rds.match ?? rds.Match;
  const rdsItem = rds.item ?? rds.Item;
  // item 列可能是可读队名；旧单 token 可能只在 item；market 可能只在 match
  const tokenId = String(
    (official as OfficialView)?.order?.tokenId
      ?? storedToken
      ?? (isBarePfItemLabel(rdsItem) ? rdsItem : "")
      ?? "",
  ).trim();
  const marketId = String(
    (official as OfficialView)?.marketId
      ?? storedMarket
      ?? extractPfMarketIdHint(rdsMatch, storedMarket)
      ?? "",
  ).trim();

  const labels = resolvePfOrderLabels({
    marketId,
    tokenId,
    match: rdsMatch,
    bet: rds.bet ?? rds.Bet,
    item: rdsItem,
  });

  return {
    provider: "PredictFun",
    orderId: hash || apiId,
    odds,
    createAt,
    betMoney,
    reward: 0,
    money: Number(rds.money ?? rds.Money) || 0,
    status,
    game: "",
    match: labels.match,
    bet: labels.bet,
    item: labels.item,
    link: (() => {
      const n = Number(rds.link ?? rds.Link);
      return Number.isFinite(n) && n !== 0 ? n : undefined;
    })(),
    pfOfficialStatus: (official as OfficialView)?.status ? String((official as OfficialView).status) : undefined,
    pfApiOrderId: apiId || undefined,
    pfOrderHash: hash || undefined,
    pfAmountFilled: (official as OfficialView)?.amountFilled != null ? String((official as OfficialView).amountFilled) : undefined,
    pfMarketId: marketId || undefined,
    pfTokenId: tokenId || undefined,
    pfSellState: rds.pfSellState ? String(rds.pfSellState) : undefined,
    pfSide: rds.pfSide ? String(rds.pfSide) : undefined,
    pfBuyOrderId: rds.pfBuyOrderId ? String(rds.pfBuyOrderId) : undefined,
    pfShares: Number(rds.pfShares) > 0 ? Number(rds.pfShares) : undefined,
    pfHoldShares: Number(rds.pfHoldShares) > 0 ? Number(rds.pfHoldShares) : undefined,
    pfNotionalUsdt: Number(rds.pfNotionalUsdt) > 0 ? Number(rds.pfNotionalUsdt) : undefined,
    pfFillCostUsdt: Number(rds.pfFillCostUsdt) > 0 ? Number(rds.pfFillCostUsdt) : undefined,
    pfBookPrice: (() => {
      const n = Number(rds.pfBookPrice);
      return Number.isFinite(n) && n > 0 && n < 1 ? n : undefined;
    })(),
    pfFeeAmountWei: rds.pfFeeAmountWei ? String(rds.pfFeeAmountWei) : undefined,
    pfFeeType: rds.pfFeeType === "SHARES" || rds.pfFeeType === "COLLATERAL"
      ? rds.pfFeeType
      : undefined,
    pfFeeUsdt: rds.pfFeeUsdt != null && Number.isFinite(Number(rds.pfFeeUsdt))
      ? Number(rds.pfFeeUsdt)
      : undefined,
    pfFeeRateBps: (() => {
      const n = Number(rds.pfFeeRateBps);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    })(),
  };
}


function mapRdsStatusToVenue(raw: unknown): PfVenueOrderStatus {
  const s = String(raw ?? "").toLowerCase();
  if (s === "reject")
    return "reject";
  if (s === "pending")
    return "pending";
  if (s === "win")
    return "win";
  if (s === "lose")
    return "lose";
  if (s === "return")
    return "return";
  return "none";
}


export function isOpenChangmenOrderStatus(raw?: unknown): boolean {
  const s = String(raw ?? "").toLowerCase();
  return s === "none" || s === "pending" || s === "";
}
