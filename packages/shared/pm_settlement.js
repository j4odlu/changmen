import { polymarketMarketAssetIds, polymarketConditionsAgree, polymarketMarketHasAsset, polymarketOfficialWinner } from "./pm_market_assets.js";

/** A final payout receipt is bound to the exact condition and held asset, never the financial status. */
export function polymarketFinalPayout(market, assetId) {
  const conditionId = String(market?.conditionId ?? market?.condition_id ?? "").trim().toLowerCase();
  if (!conditionId || !polymarketConditionsAgree(market?.conditionId, market?.condition_id)
    || !polymarketMarketHasAsset(market, assetId)) return undefined;
  const payouts = splitPayouts(market);
  if (payouts) {
    const index = polymarketMarketAssetIds(market).indexOf(assetId.trim());
    return { conditionId, assetId, price: payouts[index] / 1_000_000, source: "resolution" };
  }
  const winner = polymarketOfficialWinner(market).assetId;
  if (!winner) return undefined;
  return { conditionId, assetId, price: winner === assetId ? 1 : 0, source: "clob" };
}

export function polymarketVerifiedOrderPayout(order) {
  const receipt = order?.pmSettlement;
  if (!receipt || !["resolution", "clob"].includes(receipt.source)
    || !Number.isFinite(receipt.price) || receipt.price < 0 || receipt.price > 1
    || Math.round(receipt.price * 1_000_000) / 1_000_000 !== receipt.price
    || !order.pmConditionId || !receipt.conditionId
    || !polymarketConditionsAgree(order.pmConditionId, receipt.conditionId)
    || !order.pmTokenId || receipt.assetId !== order.pmTokenId) return undefined;
  const result = receipt.price === 0.5 ? "equal_split" : receipt.price === 1 ? "win" : receipt.price === 0 ? "lose" : "split";
  if (result === "split" && receipt.source !== "resolution") return undefined;
  return order.pmMatchResult === result ? receipt.price : undefined;
}

/** [changmen 扩展] Data API v2 final payouts are micro-USDC per share, never live prices. */
function splitPayouts(market) {
  const resolution = market?.finalResolution;
  const condition = market?.conditionId ?? market?.condition_id;
  const ids = polymarketMarketAssetIds(market);
  return condition && resolution?.condition_id
    && polymarketConditionsAgree(condition, market?.conditionId, market?.condition_id, resolution.condition_id)
    && ids.length === 2 && resolution.status === "resolved"
    && Array.isArray(resolution.payouts) && resolution.payouts.length === 2
    && resolution.payouts.every(value => Number.isSafeInteger(value) && value > 0)
    && resolution.payouts[0] + resolution.payouts[1] === 1_000_000
    && (!market.clobOnlyAssetOrder || resolution.payouts[0] === 500_000)
    ? resolution.payouts : undefined;
}

export function polymarketEqualSplitResolved(market) {
  return splitPayouts(market)?.[0] === 500_000;
}

export function polymarketSplitKind(market) {
  const payouts = splitPayouts(market);
  return payouts && (payouts[0] === 500_000 ? "equal_split" : "split");
}

/** Only terminal-looking markets need the extra public finality read. A 0.5 quote alone is insufficient. */
export function polymarketNeedsFinalResolution(market) {
  if (!market || splitPayouts(market)) return false;
  const winners = Array.isArray(market.tokens) ? market.tokens.filter(token => token?.winner === true) : [];
  return (winners.length !== 1 || market.fallbackResolutionType === "equal_split") && (market.closed === true
    || market.umaResolutionStatus === "resolved" || market.uma_resolution_status === "resolved");
}

export function polymarketWithFinalResolution(market, rows) {
  const condition = String(market?.conditionId ?? market?.condition_id ?? "").toLowerCase();
  if (!condition || !Array.isArray(rows)) return market;
  const matches = rows.filter(row => String(row?.condition_id ?? "").toLowerCase() === condition);
  if (matches.length !== 1) return market;
  const next = { ...market, finalResolution: matches[0] };
  return splitPayouts(next) ? next : market;
}

export function polymarketIsEqualSplitOrder(order) {
  const value = order?.pmMatchResult ?? order?.PmMatchResult;
  return value === "equal_split" || value === "EqualSplit";
}

/** Legacy equal splits predate receipts. Unequal splits always require a bound receipt. */
export function polymarketSplitOrderPrice(order) {
  if (polymarketIsEqualSplitOrder(order)) return 0.5;
  return order?.pmMatchResult === "split" ? polymarketVerifiedOrderPayout(order) : undefined;
}

/** Financial status and the market outcome are separate. A flat result uses Return in storage. */
export function polymarketProfitStatus(money) {
  return money > 0 ? "win" : money < 0 ? "lose" : "return";
}

/** Remaining all-in cost already includes fees. Realized sales P&L must not include a prior paper result. */
export function polymarketEqualSplitAmounts(remainingShares, remainingCost, realizedPnl = 0) {
  return polymarketSplitAmounts(0.5, remainingShares, remainingCost, realizedPnl);
}

export function polymarketSplitAmounts(price, remainingShares, remainingCost, realizedPnl = 0) {
  if (!Number.isFinite(price) || price <= 0 || price >= 1) return null;
  if (![remainingShares, remainingCost, realizedPnl].every(value => typeof value === "number" && Number.isFinite(value))
    || remainingShares < 0 || remainingCost < 0) return null;
  const reward = Math.round(remainingShares * price * 10000) / 10000;
  const money = Math.round((realizedPnl + reward - remainingCost) * 10000) / 10000;
  return { reward, money, status: polymarketProfitStatus(money) };
}
