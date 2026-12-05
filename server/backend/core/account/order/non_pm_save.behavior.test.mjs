import { describe, expect, it } from "vitest";
import { finalizeNonPolymarketSave as finalize, mergeOtherProviderLogicalSave as other } from "./save_non_pm.js";
import { mergePredictFunLogicalSave as pf } from "./save_pf.js";

describe("non-PM order save preservation boundaries", () => {
  it("returns the original mutable raw target without writing aggregate amounts in the common policy", () => {
    const extra = Object.freeze({ retained: true }), merged = { money: 9, betMoney: 8, extra };
    const result = finalize(merged, {}, 1, 2);
    expect(result).toEqual({ raw: merged, money: 1, bet_money: 2 });
    expect(result.raw).toBe(merged);
    expect(result.raw.extra).toBe(extra);
    expect(result.raw.money).toBe(9);
    expect(result.raw.betMoney).toBe(8);
  });

  it("restores fee type and nullable USDT only when missing fee wei is restored", () => {
    const prev = Object.freeze({ pfFeeAmountWei: " 123 ", pfFeeType: "SHARES", pfFeeUsdt: 0.1 });
    expect(finalize({ pfFeeAmountWei: " ", pfFeeUsdt: 0 }, prev, 0, 0).raw).toMatchObject({ pfFeeAmountWei: " 123 ", pfFeeType: "SHARES", pfFeeUsdt: 0 });
    expect(finalize({ pfFeeAmountWei: "456" }, prev, 0, 0).raw).not.toHaveProperty("pfFeeType");
    expect(finalize({ pfFeeAmountWei: "456" }, prev, 0, 0).raw).not.toHaveProperty("pfFeeUsdt");
    expect(finalize({}, { ...prev, pfFeeType: "shares" }, 0, 0).raw).not.toHaveProperty("pfFeeType");
  });

  it("retains zero and coercible current rates while restoring invalid rates as numbers", () => {
    const prev = { pfFeeRateBps: "20", pfChangmenCodeFeeRateBps: "30" };
    for (const value of [null, "", false, 0, "0", "7"]) {
      expect(finalize({ pfFeeRateBps: value, pfChangmenCodeFeeRateBps: value }, prev, 0, 0).raw).toMatchObject({ pfFeeRateBps: value, pfChangmenCodeFeeRateBps: value });
    }
    expect(finalize({ pfFeeRateBps: -1, pfChangmenCodeFeeRateBps: Infinity }, prev, 0, 0).raw).toMatchObject({ pfFeeRateBps: 20, pfChangmenCodeFeeRateBps: 30 });
  });

  it("uses positive-only preservation for fees and costs but allows zero sell proceeds", () => {
    const prev = { pfChangmenCodeFeeUsdt: "2", pfChangmenCodeFeeShares: "3", pfFillCostUsdt: "4", pfSellProceeds: "5" };
    const result = finalize({ pfChangmenCodeFeeUsdt: 0, pfChangmenCodeFeeShares: 0, pfFillCostUsdt: 0, pfSellProceeds: 0 }, prev, 0, 0).raw;
    expect(result).toMatchObject({ pfChangmenCodeFeeUsdt: 2, pfChangmenCodeFeeShares: 3, pfFillCostUsdt: 4, pfSellProceeds: 0 });
  });

  it("derives notional from book and shares at six decimals and respects nullish source precedence", () => {
    expect(finalize({ pfBookPrice: 0.3333333, pfShares: 3 }, {}, 0, 0).raw.pfNotionalUsdt).toBe(1);
    expect(finalize({ pfBookPrice: 0, pfShares: 3 }, { pfBookPrice: 0.5 }, 0, 0).raw).not.toHaveProperty("pfNotionalUsdt");
    expect(finalize({ pfBookPrice: null, pfShares: null }, { pfBookPrice: 0.5, pfShares: 3 }, 0, 0).raw.pfNotionalUsdt).toBe(1.5);
    expect(finalize({ pfBookPrice: 0.5, pfShares: 3 }, { pfNotionalUsdt: "7" }, 0, 0).raw.pfNotionalUsdt).toBe(7);
  });

  it("keeps book prices strictly inside zero and one and does not normalize valid current strings", () => {
    expect(finalize({ pfBookPrice: "0.6" }, { pfBookPrice: 0.5 }, 0, 0).raw.pfBookPrice).toBe("0.6");
    for (const value of [0, 1, -1, Infinity, "bad"]) expect(finalize({ pfBookPrice: value }, { pfBookPrice: "0.5" }, 0, 0).raw.pfBookPrice).toBe(0.5);
  });

  it("clears reject share fields after earlier notional calculations without trimming status", () => {
    const prev = Object.freeze({ pfShares: 5, pfSharesWei: "5000000000000000000", pfHoldShares: 4, pfHoldSharesWei: "4000000000000000000", pfBookPrice: 0.5 });
    for (const status of ["reject", "RETURN"]) {
      const result = finalize({ status, pfShares: 5, pfSharesWei: "intent", pfHoldShares: 4, pfHoldSharesWei: "intent" }, prev, 0, 0).raw;
      for (const field of ["pfShares", "pfSharesWei", "pfHoldShares", "pfHoldSharesWei"]) expect(result).not.toHaveProperty(field);
      expect(result.pfNotionalUsdt).toBe(2.5);
    }
    expect(finalize({ status: " reject " }, prev, 0, 0).raw.pfShares).toBe(5);
  });

  it("does not invent pending hold shares but still retains previous positive hold", () => {
    expect(finalize({ status: "PENDING", pfShares: 5 }, {}, 0, 0).raw).not.toHaveProperty("pfHoldShares");
    expect(finalize({ status: "pending", pfShares: 5 }, { pfHoldShares: "4" }, 0, 0).raw.pfHoldShares).toBe(4);
    expect(finalize({ status: " pending ", pfShares: 5 }, {}, 0, 0).raw.pfHoldShares).toBe(5);
  });

  it("uses real SHARES fee deduction and gives stored positive hold priority", () => {
    const raw = { status: "none", pfShares: 5, pfSharesWei: "5000000000000000000", pfFeeAmountWei: "1000000000000000000", pfFeeType: "SHARES" };
    expect(finalize({ ...raw }, {}, 0, 0).raw.pfHoldShares).toBe(4);
    expect(finalize({ ...raw, pfHoldShares: 3 }, {}, 0, 0).raw.pfHoldShares).toBe(3);
  });

  it("clears sell IDs only for strict clear flag or own blank ID on an open state", () => {
    const prev = { pfSellOrderId: "old" };
    const explicit = finalize({ pfClearSellOrderId: true, pfSellOrderId: "new" }, prev, 0, 0).raw;
    expect(explicit).not.toHaveProperty("pfSellOrderId");
    expect(explicit).not.toHaveProperty("pfClearSellOrderId");
    expect(finalize({ pfClearSellOrderId: "true" }, prev, 0, 0).raw.pfSellOrderId).toBe("old");
    expect(finalize({ pfSellState: "OPEN", pfSellOrderId: " " }, prev, 0, 0).raw).not.toHaveProperty("pfSellOrderId");
    expect(finalize(Object.assign(Object.create({ pfSellOrderId: "" }), { pfSellState: "open" }), prev, 0, 0).raw.pfSellOrderId).toBe("old");
    expect(finalize({ pfSellState: " open ", pfSellOrderId: "" }, prev, 0, 0).raw.pfSellOrderId).toBe("old");
  });

  it("distinguishes numeric zero credit from string zero and lowercases ledger state without trimming", () => {
    const prev = { pfPendingCreditUsdt: 8 };
    expect(finalize({ pfPendingCreditUsdt: 0 }, prev, 0, 0).raw.pfPendingCreditUsdt).toBe(0);
    expect(finalize({ pfPendingCreditUsdt: "0" }, prev, 0, 0).raw.pfPendingCreditUsdt).toBe(8);
    expect(finalize({ pfLedgerState: "CREDITED" }, prev, 0, 0).raw.pfPendingCreditUsdt).toBe(0);
    expect(finalize({ pfLedgerState: "credited", pfPendingCreditUsdt: -1 }, prev, 0, 0).raw.pfPendingCreditUsdt).toBe(-1);
    expect(finalize({ pfLedgerState: " credited " }, prev, 0, 0).raw.pfPendingCreditUsdt).toBe(8);
  });

  it("preserves PF identity values and only a strict previous true signing marker", () => {
    const marker = Object.freeze({ toString: () => "token" }), prev = Object.freeze({ pfTokenId: marker, pfOrderHash: " old ", pfSide: "buy", pfUserSigned: true });
    const target = { pfTokenId: " ", pfUserSigned: false };
    const result = pf(null, prev, target, 1, 2);
    expect(result.raw).toBe(target);
    expect(target.pfTokenId).toBe(marker);
    expect(target.pfOrderHash).toBe(" old ");
    expect(target.pfUserSigned).toBe(true);
    expect(pf(null, { pfUserSigned: "true" }, {}, 1, 2).raw).not.toHaveProperty("pfUserSigned");
  });

  it("preserves PF buy amounts only at the existing near-zero threshold", () => {
    for (const value of [0, 1e-9, -1e-9]) expect(pf(null, { money: 7, betMoney: 8 }, {}, value, value)).toMatchObject({ money: 7, bet_money: 8, raw: { money: 7, betMoney: 8 } });
    expect(pf(null, { money: 7, betMoney: 8 }, {}, 1.000001e-9, -1.000001e-9)).toMatchObject({ money: 1.000001e-9, bet_money: -1.000001e-9 });
    expect(pf(null, { money: 1e-9, betMoney: -1e-9 }, {}, 0, 0)).toMatchObject({ money: 0, bet_money: 0 });
  });

  it("always zeroes PF sell profit and retains its previous proceeds mirror", () => {
    expect(pf(null, { pfSide: "sell", money: 7, betMoney: 8 }, { pfSide: "SELL" }, 9, 0)).toMatchObject({ money: 0, bet_money: 8, raw: { money: 0, betMoney: 8 } });
    expect(pf(null, { pfSide: "sell", money: 7 }, { pfSide: " SELL " }, 9, 2).money).toBe(9);
  });

  it("uses raw amount nullish precedence over previous row amounts", () => {
    expect(pf({ money: 7, bet_money: 8 }, { money: 0, betMoney: 0 }, {}, 0, 0)).toMatchObject({ money: 0, bet_money: 0 });
    expect(pf({ money: "7", bet_money: "8" }, { money: null, betMoney: null }, {}, 0, 0)).toMatchObject({ money: 7, bet_money: 8 });
    expect(pf({ money: 7, bet_money: 8 }, { money: "bad", betMoney: Infinity }, {}, 0, 0)).toMatchObject({ money: 0, bet_money: 0 });
  });

  it("does not restore rejected intent wei and keeps status over Status nullish priority", () => {
    const prev = { pfSharesWei: "5000000000000000000", pfShares: 5 };
    expect(pf(null, prev, { status: "reject" }, 0, 0).raw).not.toHaveProperty("pfSharesWei");
    expect(pf(null, prev, { status: "", Status: "reject" }, 0, 0).raw.pfSharesWei).toBe(prev.pfSharesWei);
  });

  it("trims RAY ID provider aliases but retains exact provider requirements for football metadata", () => {
    const prev = Object.freeze({ rayInternalOrderId: " old ", domain: "sports", sport: "football", podClientId: "client" });
    expect(other({ Type: " RAY " }, prev, 1, 2).raw.rayInternalOrderId).toBe("old");
    expect(other({ provider: " RAY " }, prev, 1, 2).raw).not.toHaveProperty("domain");
    expect(other({ provider: "OB", Type: "RAY" }, prev, 1, 2).raw).not.toHaveProperty("rayInternalOrderId");
    expect(other({ provider: "RAY", rayInternalOrderId: 0 }, prev, 1, 2).raw.rayInternalOrderId).toBe("0");
  });

  it("retains RAY football metadata values by nullish presence without normalizing them", () => {
    const marker = Object.freeze({ retained: true }), prev = Object.freeze({ domain: "sports", sport: "football", source: 0, podClientId: false, podRayMatchId: marker });
    expect(other({ provider: "RAY", source: " ", podClientId: "", podRayMatchId: "" }, prev, 1, 2).raw).toMatchObject({ domain: "sports", sport: "football", source: 0, podClientId: false, podRayMatchId: marker });
    expect(other({ provider: "RAY", domain: "other" }, prev, 1, 2).raw.domain).toBe("other");
  });

  it("preserves partial target writes before later errors and rejects frozen targets", () => {
    const failure = Error("rate getter"), target = {};
    const prev = { pfFeeAmountWei: "123", get pfFeeRateBps() { throw failure; } };
    expect(() => finalize(target, prev, 0, 0)).toThrow(failure);
    expect(target.pfFeeAmountWei).toBe("123");
    expect(() => pf(null, {}, Object.freeze({}), 0, 0)).toThrow(TypeError);
    expect(() => other(Object.freeze({ provider: "RAY" }), { rayInternalOrderId: "id" }, 0, 0)).toThrow(TypeError);
  });

  it("does not add missing-input guards or swallow coercion failures", () => {
    expect(() => finalize(null, {}, 0, 0)).toThrow(TypeError);
    expect(() => finalize({}, null, 0, 0)).toThrow(TypeError);
    expect(() => pf(null, null, {}, 0, 0)).toThrow(TypeError);
    expect(() => other({}, null, 0, 0)).toThrow(TypeError);
    expect(() => finalize({ pfFeeRateBps: Symbol("rate") }, {}, 0, 0)).toThrow(TypeError);
  });
});
