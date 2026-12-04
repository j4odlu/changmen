import type { PlatformId } from "@changmen/api-contract";
import type { BetSide, ViewBet, ViewBetItem } from "@changmen/client-core/models/match";
import type { UserConfig } from "@changmen/client-core/types/userConfig";
import type { ArbProfitAccount } from "../types";

/** 套利检测选出的两腿（与 A8 `GetOrderOptions` 选腿逻辑一致，不含下注排序） */
export interface ArbLegs {
  homeItem: ViewBetItem;
  awayItem: ViewBetItem;
  homeOdds: number;
  awayOdds: number;
  implied: number;
}

/** [A8 可证实] bundle `IQ.isBet` 为空实现；GetOrderOptions 不因 noSameBet 在此阶段排除平台 */
function isBetStub(): boolean {
  return false;
}

/**
 * 检测是否满足套利阈值（profit～maxProfit、minOdds、平台过滤等）。
 * 对齐 A8 `IQ.GetOrderOptions` 选腿；是否实际下单由 `config.betting` 控制。
 */
export function pickArbLegs(
  bet: ViewBet,
  config: UserConfig,
  providerKeys: PlatformId[],
  accounts: ArbProfitAccount[] = [],
  _gameName?: string,
  readOdds: (item: ViewBetItem, side: BetSide) => number = (item, side) => item.getOdds(side),
  pmRayNoHedge = false,
): ArbLegs | undefined {
  if (!config)
    return undefined;

  if (pmRayNoHedge && providerKeys.includes("Polymarket") && providerKeys.includes("RAY")) {
    const original = pickArbLegs(bet, config, providerKeys, accounts, _gameName, readOdds);
    const isExcluded = original
      && ((original.homeItem.type === "Polymarket" && original.awayItem.type === "RAY")
        || (original.homeItem.type === "RAY" && original.awayItem.type === "Polymarket"));
    if (original && !isExcluded)
      return original;
    // [changmen 扩展] 合法组合至少不含 PM/RAY 之一；分别重选两腿，避免固定主腿漏掉其它场馆。
    const candidates = ["Polymarket", "RAY"].map(excluded =>
      pickArbLegs(bet, config, providerKeys.filter(p => p !== excluded), accounts, _gameName, readOdds));
    return candidates.reduce<ArbLegs | undefined>((best, legs) =>
      legs && (!best || legs.implied > best.implied) ? legs : best, undefined);
  }

  const allowSame = new Set(config.allowSameBet ?? []);
  const oddsOf = readOdds;

  const homeCandidates = bet.items.filter((v) => {
    if (config.noSameBet && !allowSame.has(v.type) && isBetStub()) {
      return false;
    }
    const homeOdds = oddsOf(v, "Home");
    return Boolean(homeOdds && homeOdds >= config.minOdds && providerKeys.includes(v.type));
  });
  const homeItem = homeCandidates.reduce<ViewBetItem | undefined>((best, cur) => {
    const odds = oddsOf(cur, "Home");
    if (!best || odds > oddsOf(best, "Home"))
      return cur;
    return best;
  }, undefined);

  const awayCandidates = bet.items.filter((v) => {
    if (homeItem && homeItem.type === v.type)
      return false;
    if (config.noSameBet && !allowSame.has(v.type) && isBetStub()) {
      return false;
    }
    const awayOdds = oddsOf(v, "Away");
    return Boolean(awayOdds && awayOdds >= config.minOdds && providerKeys.includes(v.type));
  });
  const awayItem = awayCandidates.reduce<ViewBetItem | undefined>((best, cur) => {
    const odds = oddsOf(cur, "Away");
    if (!best || odds > oddsOf(best, "Away"))
      return cur;
    return best;
  }, undefined);

  if (!homeItem || !awayItem)
    return undefined;

  const homeOdds = oddsOf(homeItem, "Home");
  const awayOdds = oddsOf(awayItem, "Away");
  const implied = 1 / (1 / homeOdds + 1 / awayOdds);

  let targetProfit = config.profit;
  const profitOverrides = accounts.filter(
    a =>
      a.profit !== 0
      && (a.provider === homeItem.type || a.provider === awayItem.type),
  );
  if (profitOverrides.length) {
    targetProfit = Math.max(...profitOverrides.map(a => a.profit));
  }
  if (implied < targetProfit || implied > config.maxProfit)
    return undefined;

  return { homeItem, awayItem, homeOdds, awayOdds, implied };
}

export function arbLegSide(
  legs: ArbLegs | undefined,
  item: ViewBetItem,
  side: BetSide,
): boolean {
  if (!legs)
    return false;
  if (side === "Home")
    return legs.homeItem.type === item.type;
  return legs.awayItem.type === item.type;
}
