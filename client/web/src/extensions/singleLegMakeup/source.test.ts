import { describe, expect, it } from "vitest";
import { LoseOrder } from "@/models/loseOrder";
import type { ViewMatch } from "@/models/match";
import { Currency, getExchange } from "@changmen/shared/currency";
import { createDefaultExtensionPrefs } from "@/types/extensionPrefs";
import { sourceKey, sourceReference, sourceMarket, sourceStillCurrent, singleLegMakeupEnabled } from "./source";
const market = { matchId: 1, betId: 2, round: 1, game: "csgo", matchTitle: "A vs B", betName: "map1" };
const row = { Type: "OB", PlayerID: 1, OrderID: "anchor", Link: -1800000000000, Status: "None", Item: "A", BetMoney: 100, Odds: 2, ClientMarket: market };
const matches = [{ id: 1, game: "csgo", bets: [{ id: 2, round: 1, homeName: "A", awayName: "B", items: [{ type: "Polymarket", homeId: "h", awayId: "a" }] }] }] as unknown as ViewMatch[];
describe("single-leg queue source adaptation", () => {
  it("preserves the old queue serialization exactly when the source marker is absent", () => {
    const original = new LoseOrder({ matchId: 1, betId: 2, betMoney: 100, betOdds: 2, linkId: 1800000000000 });
    expect(original.toJSON()).not.toHaveProperty("singleLegSource");
    expect(new LoseOrder(original.toJSON()).toJSON()).toEqual(original.toJSON());
    const marked = new LoseOrder({ ...original.toJSON(), singleLegSource: sourceKey("u", row) });
    expect(new LoseOrder(marked.toJSON()).singleLegSource).toBe(marked.singleLegSource);
    expect(new LoseOrder({ ...original.toJSON(), singleLegSource: null as unknown as string }).singleLegSource).toBe("");
  });
  it("requires independent explicit switches and an enabled band", () => {
    const prefs = createDefaultExtensionPrefs();
    expect(singleLegMakeupEnabled(prefs)).toBe(false);
    prefs.singleLeg9999Makeup = true; expect(singleLegMakeupEnabled(prefs)).toBe(false);
    prefs.makeupOddsBand.enabled = true;
    expect(singleLegMakeupEnabled(prefs, "9999")).toBe(true); expect(singleLegMakeupEnabled(prefs, "LOS")).toBe(false);
  });
  it("uses net PM exposure and the PF user's debit rather than the house fill cost", () => {
    const fx = getExchange(Currency.USDT);
    expect(sourceReference({ Type: "Polymarket", Status: "None", PmShares: 200, PmAttributedSellShares: 100, PmStakeUsdc: 50 }))
      .toEqual({ betMoney: 50 * fx, betOdds: 2 });
    expect(sourceReference({ Type: "PredictFun", Status: "None", PfHoldShares: 100, PfNotionalUsdt: 50, PfFillCostUsdt: 40 }))
      .toEqual({ betMoney: 50 * fx, betOdds: 2 });
    expect(sourceReference({ ...row, Status: "Pending" })).toBeUndefined();
    expect(sourceReference({ Type: "PredictFun", Status: "None", PfHoldShares: 0, PfShares: 100, PfNotionalUsdt: 50 })).toBeUndefined();
  });
  it("rejects missing, ambiguous or changed market identity and trusts native tokens for PM", () => {
    expect(sourceMarket(row, matches)?.target).toBe("Away");
    expect(sourceMarket({ ...row, Type: "Polymarket", PmTokenId: "a" }, matches)?.target).toBe("Home");
    expect(sourceMarket({ ...row, Item: "unknown" }, matches)).toBeUndefined();
    expect(sourceMarket({ ...row, ClientMarket: { ...market, round: 2 } }, matches)).toBeUndefined();
    const key = sourceKey("u", row);
    const queued = new LoseOrder({ singleLegSource: key, matchId: 1, betId: 2, target: "Away", betMoney: 100, betOdds: 2, linkId: row.Link });
    expect(sourceStillCurrent(queued, "u", [row], matches, new Set([key]))).toBe(true);
    expect(sourceStillCurrent(queued, "other", [row], matches, new Set([key]))).toBe(false);
    expect(sourceStillCurrent(queued, "u", [{ ...row, Link: row.Link - 1 }], matches, new Set([key]))).toBe(false);
    expect(sourceStillCurrent(queued, "u", [{ ...row, BetMoney: 50 }], matches, new Set([key]))).toBe(false);
  });
});
