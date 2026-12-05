import { describe, expect, it } from "vitest";
import { rowToOrder as project, toClientOrder as client, scrubClientOrder as scrub, resolveStoredLink as link, resolvePfHoldSharesFromRaw as hold, parseNum, normalizePmMatchResult } from "./dto.js";
import * as values from "./order_values.js";

const hidden = ["PfFillCostUsdt", "PfFeeAmountWei", "PfFeeType", "PfFeeUsdt", "PfFeeRateBps", "PfChangmenCodeFeeRateBps", "PfChangmenCodeFeeShares", "PfChangmenCodeFeeUsdt"];
const submission = Object.freeze({ orderId: "order", accountId: 317, makerAmount: "10000000", takerAmount: "20000000", stakeUsdc: 10, submittedAt: 1790697330729 });
const row = (raw = {}, fields = {}) => ({ provider: "Polymarket", order_id: "order", player_id: 317, link: 123, create_at: 1000, money: 7, bet_money: 8, odds: 2, status: "None", raw, ...fields });

describe("shared order read projection boundaries", () => {
  it("reexports the exact field conversion functions", () => {
    expect(parseNum).toBe(values.parseNum);
    expect(normalizePmMatchResult).toBe(values.normalizePmMatchResult);
  });

  it("preserves truthy storage values without adding numeric or string normalization", () => {
    const marker = Object.freeze({ retained: true });
    const result = project(row({}, { provider: marker, order_id: 0, match: marker, bet_money: "8", money: "7", odds: "2", status: marker, player_id: "bad", create_at: "time" }));
    expect(result).toMatchObject({ OrderID: 0, Type: marker, Match: marker, BetMoney: "8", Money: "7", Odds: "2", Status: marker, PlayerID: 0, CreateAt: "time" });
    expect(result.Player.Platform).toBe(marker);
    expect(project(row({}, { money: NaN, bet_money: false, odds: "", status: "", create_at: 0 }))).toMatchObject({ Money: 0, BetMoney: 0, Odds: 0, Status: "None", CreateAt: 0 });
  });

  it("accepts nonarray raw objects and ignores arrays and primitives", () => {
    expect(project(row(Object.create({ pmShares: 3 }))).PmShares).toBe(3);
    for (const raw of [undefined, null, false, "raw", Object.assign([], { pmShares: 9 })]) expect(project(row(raw)).PmShares).toBeUndefined();
  });

  it("uses finite nonzero links directly and the existing creation-time placeholder otherwise", () => {
    for (const value of [-7, "7", -0.5]) expect(link(value, "ignored", 1000)).toBe(Number(value));
    for (const value of [0, -0, "", null, NaN, Infinity, "bad"]) expect(link(value, "ignored", 1000)).toBe(1000);
    expect(() => link(Symbol("link"), "ignored", 1000)).toThrow(TypeError);
  });

  it("zeros only the matching venue sell profit while keeping stake and source rows unchanged", () => {
    const raw = Object.freeze({ pmSide: "sell", pfSide: "buy" });
    expect(project(Object.freeze(row(raw))).Money).toBe(0);
    expect(project(row(raw, { provider: "PredictFun" })).Money).toBe(7);
    expect(project(row({ pfSide: "SELL" }, { provider: " PredictFun " }))).toMatchObject({ Money: 0, BetMoney: 8 });
    expect(project(row({ pmSide: " SELL " })).Money).toBe(7);
  });

  it("prefers official submitted price and validates signed price against order and player identity", () => {
    expect(project(row({ pmOrderPrice: "0.6", pmSubmission: submission, pmFillPrice: 0.4 })).PmSubmittedPrice).toBe(0.6);
    expect(project(row({ pmSubmission: submission, pmFillPrice: 0.4 })).PmSubmittedPrice).toBe(0.5);
    expect(project(row({ pmSubmission: submission }, { player_id: 318 })).PmSubmittedPrice).toBeUndefined();
    expect(project(row({ pmSubmission: submission }, { order_id: "other" })).PmSubmittedPrice).toBeUndefined();
    expect(project(row({ pmSubmission: { ...submission, takerAmount: undefined } })).PmSubmittedPrice).toBeUndefined();
    expect(project(row({ pmOrderPrice: 0.6, pmSide: "sell" })).PmSubmittedPrice).toBeUndefined();
    expect(project(row({ pmOrderPrice: 0.6 }, { provider: " Polymarket " })).PmSubmittedPrice).toBeUndefined();
  });

  it("keeps exact case distinctions between sell-count classification and display-price gating", () => {
    const result = project(row({ pmSide: "SELL", pmSubmission: submission }));
    expect(result.Money).toBe(0);
    expect(result.PmSide).toBeUndefined();
    expect(result.PmSubmittedPrice).toBe(0.5);
  });

  it("applies GTC share and odds display overrides only for the original matching provider and side checks", () => {
    const raw = { pmGtcExecutionId: "gtc", pmGtcBuyShares: 0, pmShares: 9, pmFillPrice: 2, pmOrderPrice: 0.6 };
    const result = project(row(raw));
    expect(result.PmShares).toBe(0);
    expect(result.PmGtcBuyShares).toBe(0);
    expect(result).toHaveProperty("Odds", undefined);
    expect(result.PmFillPrice).toBeUndefined();
    expect(result).not.toHaveProperty("PmSubmittedPrice");
    expect(project(row({ ...raw, pmSide: "sell" }))).toMatchObject({ Odds: 2, PmShares: 9 });
    expect(project(row(raw, { provider: "PredictFun" }))).toMatchObject({ Odds: 2, PmShares: 9 });
  });

  it("preserves per-field zero, negative, and finite display rules", () => {
    const result = project(row({ pmShares: -2, pmStakeUsdc: -3, pmRealizedPnlUsdc: -4, pmFeeUsdc: 0, pmSellProceeds: 0, pfShares: -5, pfSellProceeds: 0, pfFeeUsdt: -6, pfFeeRateBps: 0, pfChangmenCodeFeeRateBps: 0 }));
    expect(result).toMatchObject({ PmShares: -2, PmStakeUsdc: -3, PmRealizedPnlUsdc: -4, PfShares: -5, PfSellProceeds: 0, PfFeeUsdt: -6, PfFeeRateBps: 0, PfChangmenCodeFeeRateBps: 0 });
    expect(result.PmFeeUsdc).toBeUndefined();
    expect(result.PmSellProceeds).toBeUndefined();
    expect(project(row({ pmFeeUsdc: 0, PmFeeUsdc: 2 })).PmFeeUsdc).toBeUndefined();
    expect(project(row({ pmFeeUsdc: null, PmFeeUsdc: 2 })).PmFeeUsdc).toBe(2);
  });

  it("keeps exact lifecycle literals and normalizes only PM match-result strings", () => {
    const result = project(row({ pmOrderType: "gtc", pmOrigin: "EXTERNAL", pmSellState: "CLOSED", pmSide: "BUY", pfSellState: "closing", pfSide: "sell", pfFeeType: "shares", pmMatchResult: " EQUAL_SPLIT " }));
    expect(result).not.toHaveProperty("PmOrderType");
    for (const field of ["PmOrigin", "PmSellState", "PmSide", "PfFeeType"]) expect(result[field]).toBeUndefined();
    expect(result.PfSellState).toBe("closing");
    expect(result.PmMatchResult).toBe("EqualSplit");
  });

  it("preserves settlement evidence references and normalized client market snapshots", () => {
    const evidence = Object.freeze({ unverified: true }), market = Object.freeze({ matchId: 1, betId: 2, round: 0, game: "DOTA2", matchTitle: "A vs B", betName: "全场", ignored: true });
    const result = project(row({ pmSettlement: evidence, clientMarket: market }));
    expect(result.PmSettlement).toBe(evidence);
    expect(result.ClientMarket).toEqual({ matchId: 1, betId: 2, round: 0, game: "DOTA2", matchTitle: "A vs B", betName: "全场" });
    expect(result.ClientMarket).not.toBe(market);
    expect(project(row({ pmSettlement: 0, clientMarket: {} }))).not.toHaveProperty("PmSettlement");
    expect(project(row({ clientMarket: {} }))).not.toHaveProperty("ClientMarket");
  });

  it("exposes native RAY ID only for the exact provider and keeps truthy-only metadata conversion", () => {
    expect(project(row({ rayInternalOrderId: 0 }, { provider: "RAY" })).RayInternalOrderId).toBe("0");
    expect(project(row({ rayInternalOrderId: " id " }, { provider: " RAY " }))).not.toHaveProperty("RayInternalOrderId");
    expect(project(row({ domain: 0, sport: false, source: " source ", podClientId: 7 }))).toMatchObject({ Domain: undefined, Sport: undefined, Source: " source ", PodClientId: "7" });
  });

  it("uses stored PF hold then real net fee calculation then original gross fallback", () => {
    const raw = { pfShares: 5, pfSharesWei: "5000000000000000000", pfFeeType: "SHARES", pfFeeAmountWei: "1000000000000000000" };
    expect(hold(raw)).toBe(4);
    expect(hold({ ...raw, pfHoldShares: "3" })).toBe(3);
    expect(hold({ ...raw, pfFeeAmountWei: "6000000000000000000" })).toBe(5);
    expect(hold({ ...raw, pfSide: "SELL", pfHoldShares: 3 })).toBeUndefined();
    expect(hold(Object.assign([], { PfShares: 2 }))).toBe(2);
  });

  it("keeps PF lowercase fields before aliases through nullish precedence", () => {
    expect(hold({ pfHoldShares: 0, PfHoldShares: 9, pfShares: 2 })).toBe(2);
    expect(hold({ pfHoldShares: null, PfHoldShares: 9 })).toBe(9);
    expect(hold({ pfSide: "", PfSide: "sell", pfShares: 2 })).toBe(2);
    for (const raw of [null, undefined, false, "raw"]) expect(hold(raw)).toBeUndefined();
  });

  it("normalizes position events for display without exposing original event object references", () => {
    const events = Object.freeze([{ id: " X ", at: 2, shares: 1 }, { id: "x", at: 1, shares: 9 }]);
    const result = project(row(Object.freeze({ positionEvents: Object.freeze({ sells: events }) })));
    expect(result.PositionEvents.sells).toHaveLength(1);
    expect(result.PositionEvents.sells[0].shares).toBe(1);
    expect(result.PositionEvents.sells[0]).not.toBe(events[0]);
    expect(project(row({}))).toHaveProperty("PositionEvents", undefined);
  });

  it("removes exactly the existing eight PF internal fields on a fresh client object", () => {
    const nested = Object.freeze({ retained: true }), input = Object.freeze({ ...Object.fromEntries(hidden.map(field => [field, 7])), Type: "OB", PfNotionalUsdt: 9, PmFeeUsdc: 2, nested });
    const result = scrub(input);
    expect(result).toEqual({ Type: "OB", PfNotionalUsdt: 9, PmFeeUsdc: 2, nested });
    expect(result).not.toBe(input);
    expect(result.nested).toBe(nested);
    expect(input.PfFillCostUsdt).toBe(7);
  });

  it("folds PF closing case-insensitively without trimming state or other providers", () => {
    expect(scrub({ Type: " PredictFun ", PfSellState: "CLOSING" }).PfSellState).toBe("open");
    expect(scrub({ Type: "predictfun", PfSellState: "closing" }).PfSellState).toBe("closing");
    expect(scrub({ Type: "PredictFun", PfSellState: " closing " }).PfSellState).toBe(" closing ");
  });

  it("retains scrub primitive identity, object-rest own-property semantics, and array conversion", () => {
    for (const input of [null, undefined, false, 0, "order", () => {}]) expect(scrub(input)).toBe(input);
    expect(scrub(Object.assign(Object.create({ inherited: 1 }), { own: 2 }))).toEqual({ own: 2 });
    expect(scrub(["value"])).toEqual({ 0: "value" });
  });

  it("composes the same projection and scrub rules for client orders", () => {
    const source = Object.freeze(row(Object.freeze({ pfSide: "buy", pfSellState: "closing", pfFillCostUsdt: 3, pfFeeUsdt: 1, pfNotionalUsdt: 4 }), { provider: "PredictFun" }));
    expect(client(source)).toEqual(scrub(project(source)));
    expect(client(source).PfSellState).toBe("open");
    expect(project(source).PfSellState).toBe("closing");
    for (const field of hidden) expect(client(source)).not.toHaveProperty(field);
  });

  it("preserves repeated raw/status reads, missing-row failures and coercion exceptions", () => {
    const trace = [], raw = {}, source = row(raw);
    Object.defineProperty(source, "raw", { get() { trace.push("raw"); return raw; } });
    project(source);
    expect(trace).toEqual(["raw", "raw", "raw", "raw"]);
    expect(() => project(null)).toThrow(TypeError);
    const failure = Error("raw getter");
    expect(() => project({ get raw() { throw failure; } })).toThrow(failure);
    expect(() => project(row({ pmShares: Symbol("shares") }))).toThrow(TypeError);
    expect(() => scrub({ get PfFillCostUsdt() { throw failure; } })).toThrow(failure);
  });
});
