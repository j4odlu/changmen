/** [changmen 扩展] 原单 → 旧补单队列的身份及金额适配；不提交、确认或计数。 */
import type { OrderRow } from "@/types/order";
import type { ViewMatch } from "@/models/match";
import type { LoseOrder } from "@/models/loseOrder";
import type { ExtensionPrefs } from "@/types/extensionPrefs";
import { isLowOddsSingleLink, isSingleLegRateLink } from "@changmen/client-core/shared/format";
import { resolvePmRemainingShares } from "@changmen/venue-browser/polymarket";
import { Currency, getExchange } from "@changmen/shared/currency";

export type SourceMode = "9999" | "LOS";
export const sourceKey = (owner: string, row: Pick<OrderRow, "Type" | "PlayerID" | "OrderID">): string =>
  JSON.stringify([owner, row.Type, Number(row.PlayerID), String(row.OrderID).toLowerCase()]);
export function sourceMode(link: unknown): SourceMode | undefined {
  const value = Number(link);
  return isLowOddsSingleLink(value) ? "LOS" : isSingleLegRateLink(value) ? "9999" : undefined;
}
export function singleLegMakeupEnabled(prefs: ExtensionPrefs | undefined, mode?: SourceMode): boolean {
  if (prefs?.makeupOddsBand?.enabled !== true) return false;
  return mode === "LOS" ? prefs.lowOddsSingleMakeup === true : mode === "9999" ? prefs.singleLeg9999Makeup === true
    : prefs.lowOddsSingleMakeup === true || prefs.singleLeg9999Makeup === true;
}
export function isUnhedgedSource(row: OrderRow, rows: readonly OrderRow[]): boolean {
  if (!sourceMode(row.Link) || !row.OrderID || !row.PlayerID || !row.Type || row.DisplayOnly || row.Domain === "sports"
    || row.PmSide === "sell" || row.PfSide === "sell" || row.PmGtcExecutionId || row.PmOrderType === "GTC") return false;
  return !rows.some(peer => peer !== row && Number(peer.Link) === Number(row.Link)
    && !peer.DisplayOnly && peer.PmSide !== "sell" && peer.PfSide !== "sell"
    && !["reject", "return"].includes(String(peer.Status).toLowerCase()));
}
export function sourceReference(row: OrderRow): { betMoney: number; betOdds: number } | undefined {
  if (String(row.Status).toLowerCase() !== "none") return;
  let cost = Number(row.BetMoney);
  let payout = cost * Number(row.Odds);
  const fx = getExchange(Currency.USDT);
  if (row.Type === "Polymarket") {
    if (row.PmSellState === "closed" || row.PmSellState === "settled") return;
    cost = Number(row.PmStakeUsdc) * fx; // 已是剩余成本，不能再次按份额扣减。
    payout = resolvePmRemainingShares(row) * fx;
  }
  if (row.Type === "PredictFun") {
    if (row.PfSellState != null && String(row.PfSellState).toLowerCase() !== "open") return;
    cost = (Number(row.PfNotionalUsdt) || cost) * fx;
    payout = Number(row.PfHoldShares ?? row.PfShares) * fx;
  }
  if (Number.isFinite(cost) && Number.isFinite(payout) && Number.isFinite(payout / cost) && cost > 0 && payout > cost)
    return { betMoney: cost, betOdds: payout / cost };
}
export function sourceMarket(row: OrderRow, matches: readonly ViewMatch[]) {
  const identity = row.ClientMarket;
  if (!identity) return;
  const match = matches.find(m => m.id === identity.matchId && m.game === identity.game);
  const bet = match?.bets.find(b => b.id === identity.betId && b.round === identity.round
    && (identity.marketCode == null || identity.marketCode === b.marketCode) && (identity.line == null || identity.line === b.line));
  if (!match || !bet) return;
  const token = row.Type === "Polymarket" ? row.PmTokenId : row.Type === "PredictFun" ? row.PfTokenId : undefined;
  const item = token ? bet.items.find(i => i.type === row.Type) : undefined;
  const home = token ? item?.homeId === token : !!row.Item && row.Item.trim() === bet.homeName.trim();
  const away = token ? item?.awayId === token : !!row.Item && row.Item.trim() === bet.awayName.trim();
  if (home === away) return;
  return { match, bet, target: home ? "Away" as const : "Home" as const };
}
export function sourceStillCurrent(order: LoseOrder, owner: string, rows: readonly OrderRow[], matches: readonly ViewMatch[], ownedKeys: ReadonlySet<string>): boolean {
  if (order.singleLegSource === undefined || !ownedKeys.has(order.singleLegSource)) return false;
  const row = rows.find(r => sourceKey(owner, r) === order.singleLegSource);
  if (!row || row.PlayerDeleted || Number(row.Link) !== order.linkId || !isUnhedgedSource(row, rows)) return false;
  const ref = sourceReference(row), market = sourceMarket(row, matches);
  return !!ref && !!market && market.match.id === order.matchId && market.bet.id === order.betId && market.target === order.target
    && Math.abs(ref.betMoney - order.betMoney) < 0.01 && Math.abs(ref.betMoney * ref.betOdds - order.betMoney * order.betOdds) < 0.01;
}
