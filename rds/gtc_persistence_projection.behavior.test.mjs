import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { resolveGtcFinancialOrder } from "./rds/orderModes/gtc/pm_gtc_financial.js";
import { gtcOrderSnapshot } from "./rds/orderModes/gtc/pm_gtc_order_snapshot.js";
import { readGtcResultIdentity } from "./rds/orderModes/gtc/pm_gtc_result_identity.js";
const financial = { pmShares: 10, pmFillPrice: 0.5, pmStakeUsdc: 5.1, pmFeeUsdc: 0.1, odds: 2, betMoney: 5.1 * 6.65 };
const facts = () => ({ orderId: "synthetic", fee: "0.1", principal: "5", matched: "10", complete: true, fills: {} });
const identity = () => ({ provider: "Polymarket", user_id: 7, player_id: 9, order_id: "ORIGINAL", raw: { pmGtcExecutionId: "execution" } });
describe("GTC persistence projection migration", () => {
  it("keeps financial gates ahead of source access", () => {
    for (const row of [{ ...facts(), orderId: "" }, { ...facts(), fee: null }, { ...facts(), complete: false }]) {
      Object.defineProperty(row, "financialOrder", { get() { throw Error("must not read"); } });
      assert.equal(resolveGtcFinancialOrder(row), undefined);
    }
  });
  it("permits failed-fill financial checking even with incomplete facts", () => {
    assert.deepEqual(resolveGtcFinancialOrder({ ...facts(), complete: false, fills: { a: { status: "FAILED" } } }, financial), financial);
    assert.equal(resolveGtcFinancialOrder({ ...facts(), complete: false, fills: { a: { status: "failed" } } }, financial), undefined);
  });
  it("preserves fresh projection values and source immutability", () => {
    const row = { ...facts(), financialOrder: financial }, before = structuredClone(row), result = resolveGtcFinancialOrder(row);
    assert.deepEqual(result, financial); assert.notEqual(result, financial); assert.deepEqual(row, before);
  });
  it("requires zero financial fields when matched shares are zero", () => {
    const row = { ...facts(), matched: "0", principal: "0", fee: "0" }, zero = Object.fromEntries(Object.keys(financial).map(key => [key, 0]));
    assert.deepEqual(resolveGtcFinancialOrder(row, zero), zero);
    assert.throws(() => resolveGtcFinancialOrder(row, { ...zero, odds: 2 }), /成交事实不一致/);
  });
  it.each(["pmShares", "pmFillPrice", "pmStakeUsdc", "pmFeeUsdc", "odds", "betMoney"])("retains raw numeric validation for %s", key => {
    assert.throws(() => resolveGtcFinancialOrder(facts(), { ...financial, [key]: String(financial[key]) }), /成交事实不一致/);
    assert.equal(resolveGtcFinancialOrder({ ...facts(), financialOrder: { ...financial, [key]: Infinity } }), undefined);
  });
  it("keeps raw supplementary snapshot values and references", () => {
    const shares = { raw: "10.000001" }, plan = { source: null, otherProvider: "RAY", otherPlayerId: 2, originalPmLeg: "A", shares };
    const snapshot = gtcOrderSnapshot({ plan, complete: false, fee: "0", revision: 0, observedAt: 0 });
    assert.equal(snapshot.requestedShares, shares); assert.equal(snapshot.factsComplete, false); assert.equal(snapshot.feeUsdc, "0"); assert.equal(snapshot.executionRevision, 0); assert.equal(snapshot.openShares, null);
    assert.equal(gtcOrderSnapshot({ plan: { ...plan, source: false } }), undefined);
    assert.equal(gtcOrderSnapshot({ plan: { ...plan, otherPlayerId: "2" } }), undefined);
  });
  it("does not query a non-PM identity", async () => {
    assert.equal(await readGtcResultIdentity({ query() { throw Error("must not query"); } }, { provider: "PB" }), false);
  });
  it("preserves SQL lock, owner/player parameters and parent normalization", async () => {
    const calls = [], row = identity(); row.raw.pmBuyOrderId = "PARENT";
    const client = { async query(sql, params) { calls.push([sql, params]); return { rows: [{ provider: "Polymarket", raw: { pmGtcResultRevision: 0, pmGtcExecutionId: "execution" } }] }; } };
    assert.equal(await readGtcResultIdentity(client, row), true);
    assert.deepEqual(calls, [["SELECT provider,raw FROM orders WHERE user_id=$1 AND player_id=$2\n    AND lower(order_id)=lower($3) FOR UPDATE", [7, 9, "parent"]]]);
    row.raw.pmBuyOrderId = ""; await readGtcResultIdentity(client, row); assert.equal(calls[1][1][2], "");
  });
  it.each([[], [{ provider: "Polymarket" }], [{ raw: { pmGtcResultRevision: null } }]].map(rows => ({ rows })))("leaves unconfirmed originals untouched %j", async ({ rows }) => {
    assert.equal(await readGtcResultIdentity({ query: async () => ({ rows }) }, identity()), false);
  });
  it.each([{ provider: "PB" }, { raw: { pmSide: "sell" } }, { raw: { pmGtcExecutionId: "other" } }])("rejects confirmed identity mismatch %j", async patch => {
    const canonical = { provider: "Polymarket", raw: { pmGtcResultRevision: 1, pmGtcExecutionId: "execution", ...patch.raw }, ...Object.fromEntries(Object.entries(patch).filter(([k]) => k !== "raw")) };
    await assert.rejects(readGtcResultIdentity({ query: async () => ({ rows: [canonical] }) }, identity()), /身份不一致/);
  });
  it("propagates original query failures", async () => {
    const marker = Error("synthetic query failure");
    await assert.rejects(readGtcResultIdentity({ query: async () => { throw marker; } }, identity()), error => error === marker);
  });
});
