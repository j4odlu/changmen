import { describe, expect, it } from "vitest";
import { mergePolymarketSettlementForSave as merge } from "./polymarket_order_settlement.js";

const condition = "0x" + "a".repeat(64);
const receipt = price => ({ conditionId: condition, assetId: "token", source: "clob", price });
const base = { pmSide: "buy", pmShares: 100, pmConditionId: condition, pmTokenId: "token", pmSellState: "open", status: "none", betMoney: 268, money: 0 };
function run(raw, options = {}) {
  return merge({ prevRow: null, prevRaw: {}, incoming: raw, raw, money: 0, betMoney: 268, ...options });
}

describe("PM final settlement persistence boundaries", () => {
  it("creates a shallow raw copy and retains unknown field references", () => {
    const marker = Object.freeze({ retained: true }), raw = Object.freeze({ ...base, marker });
    const result = run(raw);
    expect(result.raw).toEqual(raw);
    expect(result.raw).not.toBe(raw);
    expect(result.raw.marker).toBe(marker);
    expect(result).toMatchObject({ money: 0, bet_money: 268 });
  });

  it("skips all buy settlement policies for sell sides without trimming side values", () => {
    const raw = { ...base, status: "win", pmSide: "SELL", pmMatchResult: "win", pmSettlement: receipt(1) };
    expect(run(raw, { money: 9 })).toMatchObject({ money: 9, raw: { money: 0 } });
    expect(run({ ...raw, pmSide: " SELL " })).toMatchObject({ money: 397, raw: { status: "win" } });
  });

  it("preserves prior final zero amounts before raw values through nullish row precedence", () => {
    const prevRaw = { ...base, pmMatchResult: "equal_split", money: 8, betMoney: 9, reward: 10, status: "return", pmSellState: "settled" };
    const result = run(base, { prevRaw, prevRow: { money: 0, bet_money: 0, status: "" }, money: 99 });
    expect(result).toMatchObject({ money: 0, bet_money: 0, raw: { money: 0, betMoney: 0, status: "", reward: 10, pmMatchResult: "equal_split" } });
  });

  it("restores only own evidence fields and deletes absent or inherited evidence", () => {
    const inherited = { pmFeeUsdc: 4, pmLastSellOrderId: "inherited" };
    const prevRaw = Object.assign(Object.create(inherited), { ...base, pmMatchResult: "equal_split", pmStakeUsdc: null, pmSettlement: undefined });
    delete prevRaw.pmShares;
    const raw = { ...base, pmFeeUsdc: 99, pmStakeUsdc: 99, pmSettlement: receipt(1), pmLastSellOrderId: "late", pmShares: 999 };
    const result = run(raw, { prevRaw });
    expect(result.raw).toHaveProperty("pmStakeUsdc", null);
    expect(result.raw).toHaveProperty("pmSettlement", undefined);
    for (const field of ["pmFeeUsdc", "pmLastSellOrderId", "pmShares"]) expect(result.raw).not.toHaveProperty(field);
  });

  it("keeps closed half-payout profit and leaves existing raw status unchanged", () => {
    const raw = { ...base, pmMatchResult: "equal_split", status: "custom", money: 0 };
    expect(run(raw, { prevRaw: { pmSellState: "closed", money: 11 }, prevRow: { money: 12 } })).toMatchObject({ money: 12, raw: { pmSellState: "closed", status: "custom", money: 12 } });
    expect(run(raw, { prevRaw: { pmSellState: "CLOSED", money: 11 } })).toMatchObject({ money: 0, raw: { pmSellState: "settled", status: "return" } });
  });

  it("lets a genuine new half-payout zero replace earlier partial-sale profit", () => {
    const raw = { ...base, pmMatchResult: "equal_split", Money: 0 };
    delete raw.money;
    expect(run(raw, { prevRaw: { pmSellState: "partial", money: 13 }, money: 13 })).toMatchObject({ money: 0, raw: { status: "return", pmSellState: "settled", money: 0 } });
    expect(run({ ...raw, money: null, Money: -2 })).toMatchObject({ money: -2, raw: { status: "lose" } });
  });

  it("retains the exact attributed-share threshold and partial or closed exclusions", () => {
    for (const attributed of [0, -1, 0.0001]) expect(run({ ...base, status: "win", pmAttributedSellShares: attributed }).money).toBe(397);
    expect(run({ ...base, status: "win", pmAttributedSellShares: 0.000100001 }).money).toBe(0);
    for (const state of ["partial", "PARTIAL", "closed", "CLOSED"]) expect(run({ ...base, status: "win", pmSellState: state }).money).toBe(0);
    expect(run({ ...base, status: "win", pmSellState: " partial " }).money).toBe(397);
  });

  it("recognizes lost case-insensitively without trimming financial statuses", () => {
    for (const status of ["lose", "LOST", "Lost"]) {
      const result = run({ ...base, status });
      expect(result.money).toBe(-268);
      expect(result.raw).not.toHaveProperty("reward");
    }
    expect(run({ ...base, status: " WIN " }).money).toBe(0);
  });

  it("retains the FOK integer display comparison without adding rounding on accepted money", () => {
    const raw = { ...base, pmShares: 9.29, status: "win" };
    const result = run(raw, { money: 12.86802, betMoney: 49.08353 });
    expect(result.money).toBe(12.86802);
    expect(result.raw.money).toBe(0);
    expect(result.raw).not.toHaveProperty("reward");
    expect(run({ ...base, status: "lose" }, { money: -268.49 }).money).toBe(-268.49);
    expect(run({ ...base, status: "lose" }, { money: -269 }).money).toBe(-268);
  });

  it("always recalculates verified payouts with existing four-decimal precision", () => {
    const raw = { ...base, pmShares: 9.29, pmMatchResult: "win", pmSettlement: receipt(1), status: "return" };
    expect(run(raw, { money: 12.86802, betMoney: 49.08353 })).toMatchObject({ money: 12.695, bet_money: 49.08353, raw: { money: 12.695, reward: 61.7785, status: "win" } });
    expect(run({ ...raw, pmShares: 30 }, { betMoney: 268 })).toMatchObject({ money: -68.5, raw: { status: "lose", pmMatchResult: "win" } });
  });

  it("uses raw betMoney only when the supplied bet is not positive", () => {
    expect(run({ ...base, status: "win" }, { betMoney: 0 })).toMatchObject({ money: 397, bet_money: 0 });
    expect(run({ ...base, status: "win", betMoney: 0 }, { betMoney: 0 }).money).toBe(0);
    expect(run({ ...base, status: "win", pmShares: 0 }).money).toBe(0);
  });

  it("retains verified evidence references and removes stale evidence on a late write", () => {
    const evidence = receipt(1), prevRaw = Object.freeze({ ...base, pmSettlement: evidence, pmMatchResult: "win", money: 397, reward: 665, status: "win", pmFeeUsdc: 0 });
    const result = run(Object.freeze({ ...base, pmConditionId: "other", pmAttributedSellShares: 99 }), { prevRaw });
    expect(result.raw.pmSettlement).toBe(evidence);
    expect(result.raw.pmFeeUsdc).toBe(0);
    expect(result.raw).not.toHaveProperty("pmAttributedSellShares");
    expect(result.money).toBe(397);
  });

  it("spreads raw getters before reading the incoming side and propagates failures", () => {
    const trace = [], raw = { get extra() { trace.push("raw:extra"); return 7; } };
    const incoming = { get pmSide() { trace.push("incoming:side"); return "sell"; } };
    expect(run(raw, { incoming }).raw.extra).toBe(7);
    expect(trace).toEqual(["raw:extra", "incoming:side"]);
    const failure = Error("snapshot getter");
    expect(() => run({ get extra() { throw failure; } }, { incoming })).toThrow(failure);
    expect(trace).toHaveLength(2);
  });

  it("does not add null guards or swallow existing coercion failures", () => {
    expect(() => run(base, { incoming: null })).toThrow(TypeError);
    expect(() => run(base, { prevRaw: null })).toThrow(TypeError);
    const failure = Error("shares coercion");
    expect(() => run({ ...base, status: "win", pmShares: { valueOf() { throw failure; } } })).toThrow(failure);
  });

  it("keeps frozen previous and incoming snapshots unchanged", () => {
    const prevRaw = Object.freeze({ ...base, pmMatchResult: "equal_split", pmSellState: "settled", money: 0 });
    const incoming = Object.freeze({ ...base, pmShares: 999, status: "lose" });
    const prevRow = Object.freeze({ money: 0, bet_money: 268, status: "return" });
    const before = structuredClone({ prevRaw, incoming, prevRow });
    const result = run(incoming, { prevRaw, incoming, prevRow });
    expect({ prevRaw, incoming, prevRow }).toEqual(before);
    expect(result.raw).not.toBe(prevRaw);
    expect(result.raw).not.toBe(incoming);
  });
});
