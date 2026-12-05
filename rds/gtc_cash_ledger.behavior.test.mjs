import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { gtcOrderLedger, gtcSellRowEvent, mergeGtcSellEvents } from "./rds/orderModes/gtc/pm_gtc_ledger.js";
const order = raw => ({ bet_money: 33.915, status: "None", raw: { pmGtcExecutionId: "synthetic", pmGtcBuyShares: 10, pmGtcBuyCost: 5.1, ...raw } });
describe("GTC cash ledger migration boundaries", () => {
  it("preserves raw nested references and does not mutate orders", () => {
    const credential = { synthetic: true }, row = order({ credential }), before = structuredClone(row), result = gtcOrderLedger(row);
    assert.equal(result.raw.credential, credential); assert.notEqual(result.raw, row.raw); assert.deepEqual(row, before);
  });
  it("keeps earlier exits ahead of invalid cost reads", () => {
    const raw = { get pmGtcBuyShares() { throw Error("must not read"); } };
    assert.equal(gtcOrderLedger({ raw }), undefined);
    raw.pmGtcExecutionId = "id"; raw.pmSide = "sell";
    assert.equal(gtcOrderLedger({ raw }), undefined);
  });
  it.each([undefined, null, "", NaN, Infinity, -1])("rejects unavailable or invalid buy cost %s", pmGtcBuyCost => {
    assert.equal(gtcOrderLedger(order({ pmGtcBuyCost })), undefined);
  });
  it("keeps oversold-share tolerance and dust closure", () => {
    assert.equal(gtcOrderLedger(order({ pmAttributedSellShares: 10.01, pmSellProceeds: 6 })).raw.pmAttributedSellShares, 10);
    assert.throws(() => gtcOrderLedger(order({ pmAttributedSellShares: 10.0102, pmSellProceeds: 6 })), /卖出份数/);
    assert.equal(gtcOrderLedger(order({ pmAttributedSellShares: 9.99, pmSellProceeds: 6 })).raw.pmSellState, "closed");
  });
  it("retains normalized event identity, equal-share overwrite and extra fields", () => {
    const nested = { retained: true }, first = { id: "ONE", shares: 2, proceeds: 1, at: 1, nested, oldOnly: 7 };
    const result = mergeGtcSellEvents({ positionEvents: { sells: [first] } }, { positionEvents: { sells: [{ id: "one", shares: 2, proceeds: 1.2, at: 2 }] } });
    assert.equal(result.sells.length, 1); assert.deepEqual(result.sells[0], { ...first, id: "one", proceeds: 1.2, at: 2 });
    assert.equal(result.sells[0].nested, nested); assert.notEqual(result.sells[0], first); assert.equal(first.proceeds, 1);
  });
  it("does not let a smaller late event remove newer cash", () => {
    const result = mergeGtcSellEvents({ positionEvents: { sells: [{ id: "x", shares: 3, proceeds: 2, at: 1 }] } }, { positionEvents: { sells: [{ id: "X", shares: 2, proceeds: 99, at: 2 }] } });
    assert.equal(result.sells[0].proceeds, 2); assert.equal(result.sells[0].shares, 3);
  });
  it("keeps zero share/proceeds events but excludes invalid identifiers", () => {
    const result = mergeGtcSellEvents({ positionEvents: { sells: [null, { id: 0, shares: 1, proceeds: 1 }, { id: "zero", shares: 0, proceeds: 0 }, { id: "bad", shares: "", proceeds: 0 }] } });
    assert.deepEqual(result.sells, [{ id: "zero", shares: 0, proceeds: 0 }]);
    assert.equal(mergeGtcSellEvents(null, undefined), undefined);
  });
  it("sorts event timestamps stably without converting saved field values", () => {
    const result = mergeGtcSellEvents({ positionEvents: { sells: [{ id: "a", shares: "1", proceeds: "2", at: 3 }, { id: "b", shares: 1, proceeds: 2, at: 1 }, { id: "c", shares: 1, proceeds: 2, at: 1 }] } });
    assert.deepEqual(result.sells.map(e => e.id), ["b", "c", "a"]); assert.equal(result.sells[2].shares, "1");
  });
  it("preserves sell ID references and takes cash from bet_money", () => {
    const id = { synthetic: "id" }, result = gtcSellRowEvent({ order_id: id, create_at: "bad", bet_money: "15.96", raw: { pmSide: "SELL", pmShares: "4", pmStakeUsdc: 99 } });
    assert.equal(result.id, id); assert.equal(result.at, 0); assert.equal(result.proceeds, 2.4); assert.equal(result.shares, 4);
  });
  it("retains raw getter exceptions and evaluation count", () => {
    const marker = Error("raw field failure");
    assert.throws(() => gtcSellRowEvent({ raw: { get pmSide() { throw marker; } } }), e => e === marker);
    let reads = 0; const row = order({}); Object.defineProperty(row, "raw", { get() { reads++; return { pmGtcExecutionId: "id", pmGtcBuyShares: 0, pmGtcBuyCost: 0 }; } });
    assert.equal(gtcOrderLedger(row).money, 0); assert.equal(reads, 1);
  });
});
