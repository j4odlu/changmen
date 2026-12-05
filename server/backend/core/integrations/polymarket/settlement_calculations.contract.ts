import { computePolymarketSettlement, computePolymarketSettlementFromOrderRaw, findPolymarketWinnerIndex, polymarketBuyStakeUsdc, resolvePolymarketSettlement, parseJsonArray } from "./settlement_calculations.ts";
import type { PolymarketSettlementComputation } from "./settlement_calculations.ts";

const market = { clobTokenIds: '["101","102"]', outcomePrices: '["1","0"]' };
const result: PolymarketSettlementComputation | null = computePolymarketSettlement({ asset_id: "101", size: "100" }, market, "40");
const stored = computePolymarketSettlementFromOrderRaw({ pmTokenId: "101", pmShares: "1e3", pmAttributedSellShares: null }, market, 40);
const resolution = resolvePolymarketSettlement(market);
if (resolution?.kind === "equal_split") {
  const nullWinner: null = resolution.winningAssetId;
  void nullWinner;
}
if (result) {
  const status: "none" | "win" | "lose" | "return" = result.status;
  const reward: number = result.reward;
  // @ts-expect-error financial values remain numbers
  const textReward: string = result.reward;
  void [status, reward, textReward];
}
const prices: readonly number[] = [0.99, 0.01];
const winner: number = findPolymarketWinnerIndex(prices);
const strings: string[] = parseJsonArray([null, false, 47]);
// @ts-expect-error price remains a strict number instead of being newly coerced
polymarketBuyStakeUsdc("100", "0.5");
// @ts-expect-error winner prices require numeric values
findPolymarketWinnerIndex(["1", 0]);
// @ts-expect-error settlement calculation is synchronous
const pending: Promise<PolymarketSettlementComputation | null> = computePolymarketSettlement(null, null, 40);
// @ts-expect-error invalid or mismatched settlement can remain null
const required: PolymarketSettlementComputation = stored;
void [result, stored, resolution, winner, strings, pending, required];
