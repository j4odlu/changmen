import { mergePolymarketClobMarket } from "./pm_market_assets.js";
import { expect, test } from "vitest";
import { polymarketEqualSplitResolved, polymarketNeedsFinalResolution, polymarketWithFinalResolution, polymarketEqualSplitAmounts, polymarketFinalPayout, polymarketVerifiedOrderPayout } from "./pm_settlement.js";

const condition = "0x" + "a".repeat(64);
const resolution = { condition_id: condition, status: "resolved", payouts: [500000, 500000] };
for (const version of ["v1", "v2"]) {
  const market = { version, conditionId: condition, closed: true, outcomePrices: '["0.5","0.5"]',
    ...(version === "v2" ? { positionIds: ["201", "202"], clobTokenIds: '["101","102"]' } : { clobTokenIds: '["101","102"]' }) };
  test(`${version}: fractional payouts follow asset order and require an exact official resolution`, () => {
    const ids = version === "v2" ? ["201", "202"] : ["101", "102"];
    for (const payouts of [[540000,460000], [350000,650000], [1,999999]]) {
      const resolved = polymarketWithFinalResolution(market, [{ ...resolution, payouts }]);
      expect(polymarketEqualSplitResolved(resolved)).toBe(false);
      expect(polymarketNeedsFinalResolution(resolved)).toBe(false);
      ids.forEach((assetId, i) => {
        const receipt = polymarketFinalPayout(resolved, assetId);
        const order = { pmMatchResult: "split", pmConditionId: condition, pmTokenId: assetId, pmSettlement: receipt };
        expect(polymarketVerifiedOrderPayout(order)).toBe(payouts[i] / 1e6);
        for (const patch of [{source:"clob"}, {price:0.5000001}, {price:1}, {price:0.5}, {assetId:ids[1-i]}])
          expect(polymarketVerifiedOrderPayout({...order, pmSettlement:{...receipt,...patch}})).toBeUndefined();
      });
    }
    for (const payouts of [[0,1000000], [1,-1], [123456.5,876543.5], [350000,650001], ["350000",650000]]) {
      expect(polymarketWithFinalResolution(market, [{ ...resolution, payouts }])).toBe(market);
    }
  });
  test(`${version}: only a uniquely matched final payout proves a split`, () => {
    expect(polymarketEqualSplitResolved(market)).toBe(false);
    expect(polymarketNeedsFinalResolution(market)).toBe(true);
    expect(polymarketEqualSplitResolved(polymarketWithFinalResolution(market, [resolution]))).toBe(true);
    for (const rows of [[], [resolution, resolution], [{ ...resolution, condition_id: "other" }],
      [{ ...resolution, status: "disputed" }], [{ ...resolution, payouts: ["500000", "500000"] }],
      [{ ...resolution, payouts: [500000] }], [{ ...resolution, payouts: [1, 1] }]]) {
      expect(polymarketWithFinalResolution(market, rows)).toBe(market);
    }
    expect(polymarketEqualSplitResolved({ ...market, condition_id: "wrong", finalResolution: resolution })).toBe(false);
    expect(polymarketEqualSplitResolved({ ...market, version: "future", finalResolution: resolution })).toBe(false);
    expect(polymarketNeedsFinalResolution({ ...market, closed: false })).toBe(false);
  });
  test(`${version}: final receipts use official payouts and remain bound to the held asset`, () => {
    const assetId = version === "v2" ? "201" : "101";
    const receipt = polymarketFinalPayout({ ...market, finalResolution: resolution }, assetId);
    const order = { pmConditionId: condition, pmTokenId: assetId, pmMatchResult: "equal_split", pmSettlement: receipt };
    expect(polymarketVerifiedOrderPayout(order)).toBe(0.5);
    for (const patch of [{ pmTokenId: "other" }, { pmConditionId: "other" }, { pmMatchResult: "win" },
      { pmSettlement: { ...receipt, price: "0.5" } }, { pmSettlement: { ...receipt, source: "price" } }])
      expect(polymarketVerifiedOrderPayout({ ...order, ...patch })).toBeUndefined();
    expect(polymarketFinalPayout(market, assetId)).toBeUndefined();
    expect(polymarketFinalPayout({ ...market, finalResolution: resolution }, "other")).toBeUndefined();
  });
}
test.each([[100, 40, 0, 50, 10, "win"], [100, 60, 0, 50, -10, "lose"],
  [100, 50, 0, 50, 0, "return"], [100, 50.1, 0, 50, -.1, "lose"],
  [60, 24, -4, 30, 2, "win"]])("payout %j shares with cost %j and realized %j", (shares, cost, realized, reward, money, status) => {
  expect(polymarketEqualSplitAmounts(shares, cost, realized)).toEqual({ reward, money, status });
});
test("unknown cost or realized proceeds must not silently become zero", () => {
  for (const values of [[100, NaN, 0], [100, undefined, 0], [100, 40, null], [100, 40, Infinity], [-1, 1, 0], [1, -1, 0]]) {
    expect(polymarketEqualSplitAmounts(...values)).toBeNull();
  }
});

test("a reversed CLOB list cannot assign unequal payouts without the market outcome order", () => {
  const clob = {version:"v2",condition_id:condition,closed:true,tokens:[{token_id:"202"},{token_id:"201"}]};
  const rows = [{...resolution,payouts:[540000,460000]}];
  const fallback = mergePolymarketClobMarket(clob, undefined, condition);
  expect(polymarketWithFinalResolution(fallback,rows)).toBe(fallback);
  expect(polymarketEqualSplitResolved(polymarketWithFinalResolution(fallback,[resolution]))).toBe(true);
  const gamma = {version:"v2",conditionId:condition,positionIds:["201","202"]};
  const full = polymarketWithFinalResolution(mergePolymarketClobMarket(clob,gamma,condition),rows);
  expect(polymarketFinalPayout(full,"202")?.price).toBe(0.46);
});
