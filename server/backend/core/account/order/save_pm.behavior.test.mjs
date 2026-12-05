import { describe, expect, it } from "vitest";
import { mergePolymarketProviderSave as merge } from "./save_pm.js";
const submission = Object.freeze({ orderId: "order", accountId: 317, makerAmount: "10000000", stakeUsdc: 10, submittedAt: 1790697330729 });
function run(incoming = {}, prevRaw = {}, options = {}) {
  return merge(options.prevRow, prevRaw, incoming, options.origin, options.merged ?? { ...incoming }, options.money ?? 0, options.cost ?? 0);
}

describe("PM provider save merge boundaries", () => {
  it("mutates the supplied side before cloning sell output while preserving nested references", () => {
    const marker = Object.freeze({ retained: true }), target = { marker, pmSide: "buy" };
    const result = run({ pmSide: "SELL" }, {}, { merged: target, money: 9 });
    expect(target.pmSide).toBe("sell");
    expect(result.raw).not.toBe(target);
    expect(result.raw.marker).toBe(marker);
    expect(result.money).toBe(0);
    expect(result.raw.pmOrigin).toBe("external");
  });

  it("keeps different parent-ID priorities for changmen and external sells", () => {
    const incoming = { pmSide: "sell", pmBuyOrderId: "incoming" }, prev = { pmBuyOrderId: "old", betMoney: 8 }, merged = { pmBuyOrderId: "merged" };
    expect(run(incoming, prev, { merged: { ...merged }, origin: "changmen" }).raw.pmBuyOrderId).toBe("old");
    expect(run(incoming, prev, { merged: { ...merged }, origin: "external" }).raw.pmBuyOrderId).toBe("merged");
    expect(run(incoming, { ...prev, pmBuyOrderId: "" }, { merged: { ...merged }, origin: "changmen" }).raw.pmBuyOrderId).toBe("");
  });

  it("uses positive incoming sell cost then previous cost and keeps external stake fallback", () => {
    expect(run({ pmSide: "sell", betMoney: 3 }, { betMoney: 8 }).bet_money).toBe(3);
    expect(run({ pmSide: "sell", betMoney: 0 }, { betMoney: 8 }).bet_money).toBe(8);
    expect(run({ pmSide: "sell" }, { betMoney: -8, pmStakeUsdc: 2 }).raw.pmStakeUsdc).toBe(2);
    expect(run({ pmSide: "sell" }, { betMoney: -8 }).bet_money).toBe(-8);
    expect(run({ pmSide: "sell" }, { betMoney: -8 }, { origin: "changmen" }).bet_money).toBe(0);
  });

  it("retains side nullish precedence without trimming and exact origin marker checks", () => {
    expect(run({ pmSide: " SELL " }, {}, { origin: "changmen" }).raw.pmSide).toBe("buy");
    expect(run({ pmSide: "" }, { pmSide: "sell" }).raw.pmSide).toBe("buy");
    expect(run({ pmSide: null }, { pmSide: "sell" }).raw.pmSide).toBe("sell");
    expect(run({ pmSide: "sell" }, {}, { origin: "CHANGMEN" }).raw.pmOrigin).toBe("external");
    expect(run({ pmSide: "sell" }, { pmOrigin: "changmen" }, { origin: "external" }).raw.pmOrigin).toBe("changmen");
  });

  it("keeps official order price immutable with strict positive unit interval validation", () => {
    expect(run({ pmOrderPrice: 0.6 }, { pmOrderPrice: "0.5" }).raw.pmOrderPrice).toBe(0.5);
    expect(run({ pmOrderPrice: "0.6" }, { pmOrderPrice: 1 }).raw.pmOrderPrice).toBe(0.6);
    for (const price of [undefined, 0, 1, -1, Infinity, "bad"]) expect(run({}, {}, { merged: { pmOrderPrice: price } }).raw).not.toHaveProperty("pmOrderPrice");
    expect(run({ PmOrderPrice: 0.5 }).raw).not.toHaveProperty("pmOrderPrice");
  });

  it("restores rejected principal from validated snapshot before later fill merges", () => {
    const incoming = Object.freeze({ orderId: "order", status: "reject", money: 99, pmFeeUsdc: 1 });
    const previous = Object.freeze({ pmSubmission: submission });
    const target = { ...incoming, pmShares: 999 };
    const result = run(incoming, previous, { merged: target, cost: 99, money: 99 });
    expect(result).toMatchObject({ money: 0, bet_money: 66.5, raw: { pmStakeUsdc: 10, betMoney: 66.5, pmFeeUsdc: 0, reward: 0, money: 0, pmShares: 999 } });
    expect(result.raw.pmSubmission).toEqual(submission);
    expect(result.raw).not.toBe(target);
    expect(target.pmFeeUsdc).toBe(1);
  });

  it("prefers previous reject evidence and keeps order-ID nullish precedence", () => {
    const incoming = { orderId: "order", status: "reject", pmSubmission: { ...submission, makerAmount: "20000000", stakeUsdc: 20 } };
    expect(run(incoming, { pmSubmission: submission }).bet_money).toBe(66.5);
    expect(run({ ...incoming, orderId: "" }, { pmSubmission: submission }, { prevRow: { order_id: "order" } }).raw.pmStakeUsdc).toBeUndefined();
    expect(run({ ...incoming, orderId: null }, { pmSubmission: submission }, { prevRow: { order_id: "order" } }).bet_money).toBe(66.5);
  });

  it("does not pin requested Pending or verified unfilled Reject cost as actual fill cost", () => {
    for (const prevRow of [{ provider: "Polymarket", status: "Pending", order_id: "order", bet_money: 100 }, { status: "reject", order_id: "order", bet_money: 100 }]) {
      expect(run({ betMoney: 20, pmShares: 2 }, { betMoney: 100, pmSubmission: submission }, { prevRow }).bet_money).toBe(20);
    }
    expect(run({ betMoney: 20, pmShares: 2 }, { betMoney: 100 }, { prevRow: { status: "reject", order_id: "order" } }).bet_money).toBe(100);
  });

  it("takes maximum positive buy fill shares from previous, current alias and merged records", () => {
    expect(run({ PmShares: 12 }, { pmShares: 10 }, { merged: { pmShares: 11 } }).raw.pmShares).toBe(12);
    expect(run({ pmShares: 0, PmShares: 12 }, { pmShares: 10 }, { merged: { pmShares: 11 } }).raw.pmShares).toBe(11);
    expect(run({ pmShares: 2 }, { pmShares: Infinity }).raw.pmShares).toBe(2);
    expect(run({ pmShares: -1 }).raw.pmShares).toBe(-1);
  });

  it("prefers valid incoming fill price then merged price then previous price", () => {
    expect(run({ PmFillPrice: "0.4" }, { pmFillPrice: 0.6 }, { merged: { pmFillPrice: 0.5 } }).raw.pmFillPrice).toBe(0.4);
    expect(run({ pmFillPrice: 1 }, { pmFillPrice: 0.6 }, { merged: { pmFillPrice: 0.5 } }).raw.pmFillPrice).toBe(0.5);
    expect(run({ pmFillPrice: 0 }, { pmFillPrice: 0.6 }, { merged: { pmFillPrice: 1 } }).raw.pmFillPrice).toBe(0.6);
  });

  it("accepts explicit zero fee but rejects boolean and blank fee evidence", () => {
    expect(run({ pmFeeUsdc: 0 }, { pmFeeUsdc: 0.2 }).raw.pmFeeUsdc).toBe(0);
    expect(run({ PmFeeUsdc: "0" }, { pmFeeUsdc: 0.2 }).raw.pmFeeUsdc).toBe(0);
    for (const value of [false, true, "", " ", null]) expect(run({ pmFeeUsdc: value }, { pmFeeUsdc: 0.2 }, { merged: {} }).raw.pmFeeUsdc).toBe(0.2);
    expect(run({}, { pmFeeUsdc: 0 }).raw).not.toHaveProperty("pmFeeUsdc");
  });

  it("corrects all-in cost only with the original own numeric fee evidence", () => {
    const prev = { betMoney: 100, pmFeeUsdc: 0.2, pmStakeUsdc: 15 };
    expect(run({ betMoney: 90, pmFeeUsdc: 0 }, prev).bet_money).toBe(90);
    expect(run({ betMoney: 90, pmFeeUsdc: "0" }, prev).bet_money).toBe(100);
    expect(run({ betMoney: 90, PmFeeUsdc: 0 }, prev).bet_money).toBe(100);
    expect(run({ betMoney: 90 }, prev).raw.pmStakeUsdc).toBe(15);
  });

  it("keeps original principal once selling starts even when new fee evidence arrives", () => {
    for (const state of ["partial", "closed", "settled"]) {
      const prev = { pmOrigin: "changmen", betMoney: 100, pmFeeUsdc: 0.2, pmStakeUsdc: 6, pmAttributedSellShares: 2, pmSellState: state, money: 7 };
      expect(run({ betMoney: 90, pmFeeUsdc: 0 }, prev, { origin: "changmen" }).bet_money).toBe(100);
    }
  });

  it("retains partial-sale profit on near-zero writes and allows nonzero cumulative patches", () => {
    const prev = { pmOrigin: "changmen", pmSellState: "partial", pmAttributedSellShares: 2, money: 7, betMoney: 100 };
    for (const money of [0, 1e-9, -1e-9]) expect(run({ money }, prev).money).toBe(7);
    expect(run({ Money: -3 }, prev).money).toBe(-3);
    expect(run({}, prev).money).toBe(7);
  });

  it("keeps closed realized profit and state while permitting independent outcome updates", () => {
    const prev = { pmOrigin: "changmen", pmSellState: "closed", pmAttributedSellShares: 5, money: 7, betMoney: 100 };
    const result = run({ money: 99, pmSellState: "settled", pmMatchResult: " WIN " }, prev);
    expect(result).toMatchObject({ money: 7, raw: { money: 7, pmSellState: "closed", pmMatchResult: "win", status: "none" } });
  });

  it("advances remaining stake only after the original attributed-share threshold", () => {
    const prev = { pmOrigin: "changmen", pmSellState: "partial", pmAttributedSellShares: 2, pmStakeUsdc: 6, money: 7, betMoney: 100 };
    expect(run({ pmAttributedSellShares: 2, pmStakeUsdc: 1 }, prev).raw.pmStakeUsdc).toBe(6);
    expect(run({ pmAttributedSellShares: 2.001, pmStakeUsdc: 1 }, prev).raw.pmStakeUsdc).toBe(1);
    expect(run({ pmSellState: "settled", pmAttributedSellShares: 2 }, prev).raw.pmSellState).toBe("partial");
  });

  it("retains distinct match-result priority in manual-progress and ordinary buy paths", () => {
    const prev = { pmOrigin: "changmen", pmMatchResult: "win", pmSellState: "partial", money: 7 };
    expect(run({}, prev, { merged: { pmMatchResult: "lose" } }).raw.pmMatchResult).toBe("win");
    expect(run({}, { ...prev, pmSellState: "open" }, { merged: { pmMatchResult: "lose" } }).raw.pmMatchResult).toBe("lose");
  });

  it("protects positive proceeds and distinguishes manual trimmed last-sell IDs from ordinary preservation", () => {
    const prev = { pmOrigin: "changmen", pmSellState: "closed", pmSellProceeds: 8, pmLastSellOrderId: " old ", money: 7 };
    const closed = run({ pmSellProceeds: 9, pmLastSellOrderId: " new " }, prev);
    expect(closed.raw.pmSellProceeds).toBe(8);
    expect(closed.raw.pmLastSellOrderId).toBe("new");
    expect(run({}, { pmSellProceeds: 0 }).raw).not.toHaveProperty("pmSellProceeds");
    expect(run({}, { pmSellProceeds: "8", pmLastSellOrderId: " old " }).raw).toMatchObject({ pmSellProceeds: 8, pmLastSellOrderId: " old " });
  });

  it("reads frozen previous and incoming snapshots without mutation while retaining target partial writes", () => {
    const previous = Object.freeze({ pmShares: 10 }), incoming = Object.freeze({ pmSide: "buy", pmShares: 2 }), target = {};
    const result = run(incoming, previous, { merged: target });
    expect(result.raw.pmShares).toBe(10);
    expect(result.raw).not.toBe(target);
    expect(target.pmSide).toBe("buy");
    expect(incoming.pmShares).toBe(2);
    const failure = Error("price getter");
    const partial = {};
    expect(() => run({}, { get pmOrderPrice() { throw failure; } }, { merged: partial })).toThrow(failure);
    expect(partial.pmSide).toBe("buy");
  });

  it("keeps frozen-target, missing-input and coercion failures unchanged", () => {
    expect(() => run({}, {}, { merged: Object.freeze({}) })).toThrow(TypeError);
    expect(() => run(null)).toThrow(TypeError);
    expect(() => run({}, null)).toThrow(TypeError);
    expect(() => run({ pmShares: Symbol("shares") })).toThrow(TypeError);
  });
});
