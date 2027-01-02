import type { PolymarketSettlementSaveInput, PolymarketSettlementSaveResult } from "./polymarket_order_settlement.js";

/**
 * PM 订单入库前的最终结算保护（纯计算，不查询市场或数据库）。
 * 输入是保存流程已合并的订单；Money / betMoney 为 CNY。
 * 份额与 pmStakeUsdc / pmRealizedPnlUsdc 仍为场馆原单位。
 */
import { Currency, getExchange } from "@changmen/shared/currency";
import { polymarketSplitAmounts, polymarketSplitOrderPrice, polymarketProfitStatus, polymarketVerifiedOrderPayout } from "@changmen/shared/pm_settlement";
import { parseNum } from "./order_values.js";

// A stale paper result can accompany a new receipt. Rebuild cash from the held
// asset and the remaining cost, never from the incoming Win/Lose or money.
function saveFractionalPayout(input: PolymarketSettlementSaveInput): PolymarketSettlementSaveResult {
  const { prevRow, prevRaw, incoming, raw, betMoney } = input;
  const unchanged = () => {
    if (prevRow || prevRaw.pmTokenId || prevRaw.pmShares != null) {
      return { raw: { ...prevRaw }, money: parseNum(prevRow?.money ?? prevRaw.money, 0),
        bet_money: parseNum(prevRow?.bet_money ?? prevRaw.betMoney, betMoney) };
    }
    // A first sync can still record a fill without a usable settlement.
    const pending: Record<string, unknown> = { ...raw, status: "none", money: 0, reward: 0, pmSellState: "open" };
    delete pending.pmMatchResult;
    delete pending.pmSettlement;
    return { raw: pending, money: 0, bet_money: betMoney };
  };
  const price = polymarketSplitOrderPrice(incoming);
  if (price === undefined || polymarketSplitOrderPrice(raw) !== price
    || (prevRaw.pmTokenId && prevRaw.pmTokenId !== raw.pmTokenId)
    || (prevRaw.pmConditionId && String(prevRaw.pmConditionId).toLowerCase() !== String(raw.pmConditionId).toLowerCase()))
    return unchanged();

  const shares = Number(raw.pmShares);
  const sold = Number(raw.pmAttributedSellShares ?? 0);
  if (!Number.isFinite(shares) || !(shares > 0) || !Number.isFinite(sold) || sold < 0 || sold > shares + 0.01) return unchanged();
  if (prevRaw.pmSellState === "closed" || raw.pmSellState === "closed" || (sold > 0 && shares - sold <= 0.01)) {
    const money = prevRaw.pmSellState === "closed"
      ? parseNum(prevRow?.money ?? prevRaw.money, input.money) : input.money;
    return { raw: { ...raw, pmSellState: "closed", status: "none", money }, money, bet_money: betMoney };
  }
  const fx = getExchange(Currency.USDT);
  // A delayed snapshot may predate a partial sale. Never combine its original
  // cost / realized P&L with the newer stored remaining share count.
  if (Number(incoming.pmAttributedSellShares ?? 0) < sold) return unchanged();
  const stake = Number(raw.pmStakeUsdc);
  const cost = sold > 0 ? stake : Math.max(Number.isFinite(stake) ? stake : 0, betMoney / fx);
  if (sold > 0 && (raw.pmStakeUsdc == null || raw.pmRealizedPnlUsdc == null)) return unchanged();
  if (!sold && cost <= 0) return unchanged();
  const amounts = polymarketSplitAmounts(price, shares - sold, cost, sold > 0 ? Number(raw.pmRealizedPnlUsdc) : 0);
  if (!amounts) return unchanged();
  const money = Math.round(amounts.money * fx * 10000) / 10000;
  return { raw: { ...raw, pmSellState: "settled", status: amounts.status, money,
    reward: Math.round(amounts.reward * fx * 10000) / 10000 }, money, bet_money: betMoney };
}

export function mergePolymarketSettlementForSave({ prevRow, prevRaw, incoming, raw, money, betMoney }: PolymarketSettlementSaveInput): PolymarketSettlementSaveResult {
  // Do not mutate caller snapshots: other persistence policies still use them.
  let merged = { ...raw };
  const isSell = String(incoming.pmSide ?? prevRaw.pmSide ?? "buy").toLowerCase() === "sell";
  if (!isSell && incoming.pmMatchResult === "split")
    return saveFractionalPayout({ prevRow, prevRaw, incoming, raw, money, betMoney });
  const preserveFinalSettlement = !isSell && ((polymarketSplitOrderPrice(prevRaw) !== undefined && polymarketSplitOrderPrice(incoming) === undefined)
    || (polymarketVerifiedOrderPayout(prevRaw) !== undefined && polymarketVerifiedOrderPayout(incoming) === undefined));
  if (preserveFinalSettlement) {
    money = parseNum(prevRow?.money ?? prevRaw.money, money);
    betMoney = parseNum(prevRow?.bet_money ?? prevRaw.betMoney, betMoney);
    merged = { ...merged, pmMatchResult: prevRaw.pmMatchResult, pmSellState: prevRaw.pmSellState,
      status: prevRow?.status ?? prevRaw.status, money, reward: prevRaw.reward, betMoney };
    // Keep the evidence and its calculation inputs together on a late stale write.
    for (const field of ["pmSettlement", "pmStakeUsdc", "pmFeeUsdc", "pmShares", "pmFillPrice", "pmTokenId", "pmConditionId",
      "pmAttributedSellShares", "pmRealizedPnlUsdc", "pmSellProceeds", "pmLastSellOrderId"]) {
      if (Object.prototype.hasOwnProperty.call(prevRaw, field)) merged[field] = prevRaw[field];
      else delete merged[field];
    }
  }
  else if (!isSell && polymarketSplitOrderPrice(incoming) !== undefined) {
    merged.pmMatchResult = "equal_split";
    if (prevRaw.pmSellState === "closed") {
      money = parseNum(prevRow?.money ?? prevRaw.money, money);
      merged.money = money;
      merged.pmSellState = "closed";
    }
    else {
      // A genuine final zero must override the partial-sale zero-write guard.
      money = parseNum(incoming.money ?? incoming.Money, money);
      merged.money = money;
      merged.status = polymarketProfitStatus(money);
      merged.pmSellState = "settled";
    }
  }

  if (!isSell && !preserveFinalSettlement && polymarketSplitOrderPrice(merged) === undefined) {
    const st = String(merged.status ?? incoming.status ?? prevRow?.status ?? "").toLowerCase();
    const sellState = String(merged.pmSellState ?? prevRaw.pmSellState ?? "").toLowerCase();
    const attr = parseNum(merged.pmAttributedSellShares ?? prevRaw.pmAttributedSellShares, 0);
    const shares = parseNum(merged.pmShares ?? prevRaw.pmShares, 0);
    const bet = betMoney > 0 ? betMoney : parseNum(merged.betMoney, 0);
    const noSellProgress = attr <= 0.0001 && sellState !== "partial" && sellState !== "closed";
    const officialPrice = polymarketVerifiedOrderPayout(merged);
    if (noSellProgress && bet > 0 && shares > 0 && (officialPrice !== undefined || st === "win" || st === "lose" || st === "lost")) {
      const fx = getExchange(Currency.USDT);
      const payoutPrice = officialPrice ?? (st === "win" ? 1 : 0);
      const fair = shares * payoutPrice * fx - bet;
      const fairRounded = Math.round(fair * 10000) / 10000;
      // Orders without official receipts keep the existing FOK display rounding.
      if (officialPrice !== undefined || Math.round(Number(money) || 0) !== Math.round(fairRounded)) {
        money = fairRounded;
        merged.money = fairRounded;
        if (officialPrice !== undefined) merged.status = polymarketProfitStatus(money);
        if (officialPrice !== undefined || st === "win")
          merged.reward = Math.round(shares * payoutPrice * fx * 10000) / 10000;
      }
    }
  }
  return { raw: merged, money, bet_money: betMoney };
}
