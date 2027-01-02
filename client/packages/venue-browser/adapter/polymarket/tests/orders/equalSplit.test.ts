import { expect, test, vi } from "vitest";
import { applyPolymarketSettlement, resolvePolymarketSettlement, mergePolymarketClobWithStoredOrders, mapPolymarketTradeToVenueOrder, fetchPolymarketVenueOrdersBundle } from "@changmen/venue-browser/polymarket/orders/history/orders";
import { polymarketPluginGet } from "@changmen/venue-browser/polymarket/transport/transport";
import { pmGetTrades } from "@changmen/venue-browser/polymarket/orders/pmClientApi";
import { enrichPolymarketBuyVenueOrderWithFee } from "@changmen/venue-browser/polymarket/orders/pmFee";
import type { VenueOrder } from "@changmen/client-core/contract";
import type { PolymarketRawMarket } from "@changmen/venue-browser/polymarket/markets/parse";

vi.mock("@changmen/venue-browser/polymarket/transport/transport", () => ({ polymarketPluginGet: vi.fn() }));
vi.mock("@changmen/venue-browser/polymarket/orders/pmClientApi", () => ({pmGetTrades:vi.fn()}));
const condition = "0x" + "a".repeat(64);
function market(version: "v1" | "v2"): PolymarketRawMarket {
  return { version, conditionId: condition, closed: true, outcomePrices: '["0.5","0.5"]',
    ...(version === "v2" ? { positionIds: ["201", "202"], clobTokenIds: '["101","102"]' } : { clobTokenIds: '["101","102"]' }),
    finalResolution: { condition_id: condition, status: "resolved", payouts: [500000, 500000] } };
}
function order(version: "v1" | "v2", cost = 40): VenueOrder {
  return { provider: "Polymarket", orderId: "original", createAt: 1, game: "", match: "", bet: "", item: "Home",
    odds: 100/cost, betMoney: cost, reward: 0, money: 0, status: "none", pmOrigin: "changmen", pmSide: "buy",
    pmShares: 100, pmStakeUsdc: cost, pmFillPrice: cost/100, pmTokenId: version === "v2" ? "201" : "101",
    pmConditionId: condition, pmSellState: "open" };
}
for (const version of ["v1", "v2"] as const) {
  test.each([[40, 10, "win"], [60, -10, "lose"], [50, 0, "return"], [50.1, -.1, "lose"]] as const)(`${version}: final split cost %j -> profit %j`, (cost, money, status) => {
    const base=order(version,cost),m=market(version),trade={ asset_id: base.pmTokenId, market: condition, size: "100", side: "BUY", price:String(cost/100) };
    expect(applyPolymarketSettlement(base,trade,m)).toMatchObject({ status,money,reward:50,pmMatchResult:"equal_split",pmSellState:"settled" });
    expect(applyPolymarketSettlement(base,trade,{...m,finalResolution:undefined})).toBe(base);
    expect(applyPolymarketSettlement(base,{...trade,market:"wrong"},m)).toBe(base);
    expect(resolvePolymarketSettlement({...m,finalResolution:{...m.finalResolution,status:"disputed"}})).toBeNull();
  });
  test(`${version}: both old sync paths replace a paper result and remain idempotent`,()=>{
    const base=order(version);const stored={...base,betMoney:40 * 6.65,money:-268,status:"lose" as const,pmMatchResult:"lose" as const};
    const m=market(version),map=new Map([[condition,m]]);
    const trade={taker_order_id:base.orderId,asset_id:base.pmTokenId,market:condition,size:"100",price:"0.4",side:"BUY"};
    const fresh=mapPolymarketTradeToVenueOrder(trade,m)!;
    for(const trades of [[],[fresh]]) {
      const [next]=mergePolymarketClobWithStoredOrders(trades,[stored],1,map);
      expect(next).toMatchObject({status:"win",money:10,reward:50,pmMatchResult:"equal_split",pmSellState:"settled"});
      const persisted={...next!,betMoney:40 * 6.65,money:10 * 6.65};
      const [again]=mergePolymarketClobWithStoredOrders([fresh],[persisted],1,map);
      expect(again).toMatchObject({status:"win",money:10,pmMatchResult:"equal_split"});
    }
  });
  test(`${version}: partial sales use remaining cost plus realized proceeds; sold-out money is preserved`,()=>{
    const base=order(version),m=market(version),trade={asset_id:base.pmTokenId,market:condition,size:"100"};
    const partial={...base,pmShares:100,pmAttributedSellShares:40,pmStakeUsdc:24,pmSellProceeds:12,pmRealizedPnlUsdc:-4,pmSellState:"partial" as const,money:32,status:"win" as const,pmMatchResult:"win" as const};
    const settled=applyPolymarketSettlement(partial,trade,m);
    expect(settled).toMatchObject({money:2,reward:30,status:"win",pmRealizedPnlUsdc:-4,pmSellState:"settled",pmMatchResult:"equal_split"});
    expect(applyPolymarketSettlement(settled,trade,m)).toEqual(settled);
    const closed={...partial,pmAttributedSellShares:100,pmStakeUsdc:0,pmSellState:"closed" as const,money:17,status:"none" as const};
    expect(applyPolymarketSettlement(closed,trade,m)).toMatchObject({money:17,status:"none",pmSellState:"closed",pmMatchResult:"equal_split"});
  });
}
test("fee refresh recomputes a split payout, including a formerly flat order",async()=>{
  const base={...order("v1",50),status:"return",pmMatchResult:"equal_split",pmSellState:"settled",pmFeeUsdc:.1,reward:50};
  const tx=`0x${"a".repeat(64)}`;
  const next=await enrichPolymarketBuyVenueOrderWithFee({...base,orderId:"order"},{txHashesByOrderId:new Map([["order",[tx]]]),activityRows:[{type:"TRADE",side:"BUY",conditionId:condition,asset:"101",size:100,price:.5,usdcSize:50.1,timestamp:1,transactionHash:tx}]});
  expect(next).toMatchObject({money:-.1,status:"lose",reward:50,pmMatchResult:"equal_split"});
});
test("fee refresh keeps the bound nonuniform payout", async () => {
  const tx = "0x" + "b".repeat(64);
  const base = {...order("v1", 35), status:"return", pmSellState:"settled", pmMatchResult:"split",
    pmSettlement:{conditionId:condition,assetId:"101",source:"resolution" as const,price:0.35},reward:35};
  const next = await enrichPolymarketBuyVenueOrderWithFee(base, {
    txHashesByOrderId:new Map([[base.orderId,[tx]]]),
    activityRows:[{type:"TRADE",side:"BUY",conditionId:condition,asset:"101",size:100,price:.35,usdcSize:35.1,timestamp:1,transactionHash:tx}],
  });
  expect(next).toMatchObject({money:-.1,status:"lose",reward:35,pmMatchResult:"split"});
});
test("official fractional fill precision is kept until the payout is rounded",()=>{
  const base={...order("v1",28.5694),pmShares:62.795455};
  expect(applyPolymarketSettlement(base,{asset_id:base.pmTokenId,market:condition,size:"62.795455"},market("v1")))
    .toMatchObject({reward:31.3977,money:2.8283,status:"win"});
});
test.each(["v1","v2"] as const)("%s current order reads and binds official final payouts through the public transport",async version=>{
  const m=market(version),asset=order(version).pmTokenId;
  vi.mocked(pmGetTrades).mockResolvedValue([{taker_order_id:"new",asset_id:asset,market:condition,size:"100",price:".4",side:"BUY",status:"CONFIRMED",match_time:String(Date.now()/1000)}]);
  vi.mocked(polymarketPluginGet).mockImplementation(async raw=>{
    const url=String(raw);
    if(url.includes("/v2/resolutions?"))return {data:[m.finalResolution]};
    if(url.includes("clob.polymarket.com"))return {version,condition_id:condition,closed:true,tokens:[{token_id:asset,outcome:"Home",price:.5,winner:false},{token_id:version==="v2"?"202":"102",outcome:"Away",price:.5,winner:false}]};
    return [{...m,finalResolution:undefined}];
  });
  const bundle=await fetchPolymarketVenueOrdersBundle({accountId:1,provider:"Polymarket",token:"{}"} as never);
  expect(bundle.orders[0]).toMatchObject({status:"win",money:10,reward:50,pmMatchResult:"equal_split",pmSellState:"settled"});
  expect(vi.mocked(polymarketPluginGet).mock.calls.some(([url])=>String(url).includes("data-api.polymarket.com/v2/resolutions?condition="+condition))).toBe(true);
});

test.each([["201",350000,35,-5],["202",540000,46,6]] as const)("V2 final payout for %s survives both sync paths", (id,first,reward,money) => {
  const m = market("v2");
  m.finalResolution = {condition_id:condition,status:"resolved",payouts:[first,1000000-first]};
  const base = {...order("v2"),pmTokenId:id};
  const trade = {taker_order_id:base.orderId,asset_id:id,market:condition,size:"100",price:"0.4",side:"BUY"};
  const fresh = mapPolymarketTradeToVenueOrder(trade,m)!;
  const expected = {money,reward,pmMatchResult:"split",pmSellState:"settled",pmSettlement:{assetId:id,price:reward/100,source:"resolution"}};
  expect(fresh).toMatchObject(expected);
  for (const trades of [[],[fresh]]) {
    const [next] = mergePolymarketClobWithStoredOrders(trades,[{...base,betMoney:40*6.65}],1,new Map([[condition,m]]));
    expect(next).toMatchObject(expected);
  }
  const partial = {...base,pmAttributedSellShares:40,pmRealizedPnlUsdc:-4,pmStakeUsdc:24,pmSellState:"partial" as const};
  const settled = applyPolymarketSettlement(partial,trade,m);
  expect(settled).toMatchObject({money:id==="201"?-7:-0.4,pmSellState:"settled",status:"lose"});
  expect(applyPolymarketSettlement(settled,trade,m)).toEqual(settled);
  expect(applyPolymarketSettlement({...partial,pmSellState:"closed",pmAttributedSellShares:100,money:17},trade,m)).toMatchObject({money:17,pmSellState:"closed"});
});

test.each([0.99,0.9995,1])("price %s stays tradable until the final split, then cannot overwrite it", price => {
  const base = order("v2");
  const trade = {asset_id:"201",market:condition,size:"100"};
  const early = {...market("v2"),closed:false,finalResolution:undefined,outcomePrices:JSON.stringify([price,1-price])};
  const paper = applyPolymarketSettlement(base,trade,early);
  expect(paper).toMatchObject({pmSellState:"open",status:"win",money:60});
  expect(paper.pmSettlement).toBeUndefined();
  const other = applyPolymarketSettlement({...base,pmTokenId:"202"},{...trade,asset_id:"202"},early);
  expect(other).toMatchObject({pmSellState:"open",status:"lose",money:-40});
  const final = {...early,closed:true,finalResolution:{condition_id:condition,status:"resolved",payouts:[350000,650000]}};
  const settled = applyPolymarketSettlement(paper,trade,final);
  expect(settled).toMatchObject({pmMatchResult:"split",pmSellState:"settled",money:-5,status:"lose"});
  expect(applyPolymarketSettlement(settled,trade,early)).toEqual(settled);
});
