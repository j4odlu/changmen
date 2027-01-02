import type { GtcPlan } from "@changmen/shared/pm_gtc";
import { createGtcExecution, gtcCanCancel, mergeGtcFacts } from "@changmen/shared/pm_gtc";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildPreparedGtcBuy, gtcTradeFills, readGtcFacts, readGtcTradeHistory } from "@changmen/venue-browser/polymarket/gtc/index";

const mocks = vi.hoisted(() => ({ market: vi.fn(), getOrder: vi.fn(), trades: vi.fn(), submit: vi.fn(), build: vi.fn(), consume: vi.fn(), json: vi.fn() }));
vi.mock("@changmen/venue-browser/polymarket/realtime/userWs", () => ({ warmPolymarketUserWs: vi.fn() }));
const preparation = () => ({ data: { apiBetMoney: 5, limitPrice: 0.5, tokenId: "token", orderOptions: { tickSize: "0.01", minOrderSize: 5, version: 2, negRisk: false } }, runtime: { builder: { buildOrder: mocks.build }, clob: { isV2Order: () => true, Side: { BUY: "BUY" }, OrderType: { GTC: "GTC" }, orderToJsonV2: mocks.json }, builderCode: "builder" }, consume: mocks.consume, prepareSubmit: async () => {}, validate: () => {} });
const prepareGtcBuy = (account: Parameters<typeof buildPreparedGtcBuy>[0], option: Parameters<typeof buildPreparedGtcBuy>[1]) => buildPreparedGtcBuy(account, option, preparation() as never);
vi.mock("@changmen/venue-browser/polymarket/transport/transport", () => ({ polymarketPluginGet: mocks.market, polymarketL2Get: mocks.trades }));
vi.mock("@changmen/venue-browser/polymarket/orders/pmClientApi", () => ({ pmSubmitOrder: mocks.submit, pmGetOrder: mocks.getOrder, pmCancelOrder: vi.fn() }));
vi.mock("@changmen/venue-browser/polymarket/submission/recovery/pmSubmitJournal", () => ({ pmSignedOrderHash: () => "order", pmSubmitMaker: () => "maker" }));
vi.mock("@changmen/venue-browser/polymarket/pmOrderSubmitMode", () => ({ resolvePmOrderSubmitHttpMode: () => "direct" }));
vi.mock("@changmen/venue-browser/polymarket/auth/l2Auth", () => ({ parseTokenConfig: () => ({}), resolveFunder: () => `0x${"1".repeat(40)}`, resolveApiCreds: () => ({ apiKey: "api" }) }));
const tx=`0x${"a".repeat(64)}`;
const activityPage=(size=3,price=.5,usdc_size=1.5,transaction_hash=tx)=>({data:[{proxy_wallet:`0x${"1".repeat(40)}`,type:"TRADE",side:"BUY",token_id:"token",condition_id:"condition",size,price,usdc_size,transaction_hash,timestamp:1000}],pagination:{has_more:false,next_cursor:null}});
const plan = { tokenId: "token", conditionId: "condition", shares: "10", feeProof: { rate: "0.1", exponent: 1, takerOnly: true, observedAt: 1 } } as GtcPlan;
const trade = { id: "t", transaction_hash:tx,taker_order_id: "other", asset_id: "token", side: "SELL", size: "100", price: "0.6", status: "CONFIRMED", last_update: "1000", maker_orders: [{ order_id: "order", asset_id: "token", side: "BUY", matched_amount: "3", price: "0.5" }, { order_id: "unrelated", asset_id: "token", side: "BUY", matched_amount: "97", price: "0.5" }] };
it("shares one complete account history across originals while retaining exact fill identities", async () => {
  mocks.getOrder.mockImplementation(async (_account, id: string) => ({ id, asset_id: "token", side: "BUY", original_size: "10", size_matched: "3", status: "LIVE", associate_trades: [id === "order" ? "t" : "t2"] }));
  const second = { ...trade, id: "t2", maker_orders: [{ ...trade.maker_orders[0]!, order_id: "second" }] };
  mocks.trades.mockResolvedValue({ data: [trade, second], next_cursor: "LTE=" });
  const history = readGtcTradeHistory({} as never, 100000);
  const facts = await Promise.all([readGtcFacts({} as never, plan, "order", 100000, history), readGtcFacts({} as never, plan, "second", 101000, history)]);
  expect(mocks.trades).toHaveBeenCalledOnce(); expect(mocks.getOrder).toHaveBeenCalledTimes(2);
  expect(facts.map(row => row.fills.map(fill => [fill.tradeId, fill.shares]))).toEqual([[["t", "3"]], [["t2", "3"]]]);
});
beforeEach(() => { vi.clearAllMocks(); mocks.market.mockResolvedValue(activityPage()); mocks.build.mockImplementation(async ({ size, price }: { size: number; price: number }) => ({ makerAmount: String(Math.round(size * price * 1_000_000)), takerAmount: String(Math.round(size * 1_000_000)) })); mocks.json.mockReturnValue({ orderType: "GTC", order: {} }); });
describe("isolated GTC adapter", () => {
  it.each(["MATCHED", "MINED", "CONFIRMED", "RETRYING", "FAILED", "MATCHED_NOT_BROADCASTED"])("normalizes both wire forms of %s for exact maker and taker fills", (status) => {
    const expected = status === "MATCHED_NOT_BROADCASTED" ? "MATCHED" : status;
    for (const wire of [status, `TRADE_STATUS_${status}`, ` trade_status_${status.toLowerCase()} `]) {
      expect(gtcTradeFills({ ...trade, status: wire }, plan, "order")[0]).toMatchObject({ status: expected, role: "MAKER", shares: "3" });
      expect(gtcTradeFills({ ...trade, status: wire, taker_order_id: "order", side: "BUY", size: "2", maker_orders: [] }, plan, "order")[0])
        .toMatchObject({ status: expected, role: "TAKER", shares: "2" });
    }
  });
  it.each([undefined, "", "LIVE", "NEW_UNKNOWN_STATUS", "TRADE_STATUS_UNKNOWN", "TRADE_STATUS_TRADE_STATUS_CONFIRMED"])("keeps unsupported trade status %s blocked", (status) => {
    expect(() => gtcTradeFills({ ...trade, status }, plan, "order")).toThrow("GTC 成交状态未知");
  });
  it.each(["0", "3"])("reconciles market-resolution cancellation while retaining %s matched shares", async (matched) => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: matched,
      status: "CANCELED_MARKET_RESOLVED", associate_trades: matched === "0" ? [] : ["t"] });
    mocks.trades.mockResolvedValue({ data: matched === "0" ? [] : [trade], next_cursor: "LTE=" });
    const initial = createGtcExecution("execution", "owner", "wallet", "maker", { ...plan, orderHash: "order" }, 1);
    initial.cancel = { commandId: "cancel", state: "unknown", message: "timeout" };
    const row = mergeGtcFacts(initial, await readGtcFacts({} as never, plan, "order", 1));
    expect(row).toMatchObject({ matched, principal: matched === "0" ? "0" : "1.5", open: "0", terminal: true, complete: true, error: "",
      order: { status: "CANCELED_MARKET_RESOLVED" }, cancel: { state: "acknowledged" } });
    expect(gtcCanCancel(row)).toBe(false);
  });
  it("keeps INVALID diagnostics and confirmed fills without claiming a successful cancellation", async () => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: "3", status: "INVALID", associate_trades: ["t"] });
    mocks.trades.mockResolvedValue({ data: [trade], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, plan, "order", 1);
    const initial = createGtcExecution("execution", "owner", "wallet", "maker", { ...plan, orderHash: "order" }, 1);
    initial.cancel = { commandId: "cancel", state: "unknown", message: "timeout" };
    const row = mergeGtcFacts(initial, facts);
    expect(row).toMatchObject({ matched: "3", principal: "1.5", complete: false, terminal: false, open: null,
      order: { status: "INVALID" }, cancel: { state: "unknown" } });
    expect(row.error).toContain("INVALID"); expect(facts.fills).toHaveLength(1);
  });
  it.each(["0", "3"])("accepts omitted optional trade ids and checks %s matched shares against exact fills", async (matched) => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: matched, status: "CANCELED_MARKET_RESOLVED" });
    mocks.trades.mockResolvedValue({ data: matched === "0" ? [] : [trade], next_cursor: "LTE=" });
    const initial = createGtcExecution("execution", "owner", "wallet", "maker", { ...plan, orderHash: "order" }, 1);
    const facts = await readGtcFacts({} as never, plan, "order", 1);
    expect(mergeGtcFacts(initial, facts)).toMatchObject({ matched, open: "0", terminal: true, complete: true });
    if (matched !== "0") expect(mergeGtcFacts(initial, { ...facts, fills: [] }).complete).toBe(false);
  });
  it("includes an unsupported raw status in the diagnostic instead of silently accepting it", async () => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", status: "NEW_UNKNOWN_STATUS" });
    await expect(readGtcFacts({} as never, plan, "order", 1)).rejects.toThrow("原单状态不支持（NEW_UNKNOWN_STATUS）");
  });
  it("reconciles confirmed maker fills with long ratio prices and a MATCHED rounding remainder", async () => {
    const inputPlan = { ...plan, shares: "29.27", orderHash: "order" };
    const parts = [["3.416735", "0.510000043901561"], ["2.163266", "0.5100001571697609"], ["5", "0.51"], ["18.68", "0.51"]];
    const trades = parts.map(([shares, price], index) => ({ ...trade, id: `t${index}`,transaction_hash:`0x${String(index+1).repeat(64)}`, maker_orders: [{ ...trade.maker_orders[0]!, matched_amount: shares, price }] }));
    const cash=[1.742535,1.103265,2.55,9.5268];
    mocks.market.mockResolvedValue({data:trades.flatMap((t,i)=>activityPage(Number(t.maker_orders[0]!.matched_amount),Number(t.maker_orders[0]!.price),cash[i],t.transaction_hash).data),pagination:{has_more:false,next_cursor:null}});
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "29.27", size_matched: "29.260001", status: "MATCHED", associate_trades: trades.map(t => t.id) });
    mocks.trades.mockResolvedValue({ data: trades, next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, inputPlan, "order", 1);
    expect(facts.fills[1]?.price).toBe("0.5100001571697609");
    const initial = createGtcExecution("execution", "owner", "wallet", "maker", inputPlan, 1);
    initial.cancel = { commandId: "cancel", state: "failed", message: "order can't be found - already canceled or matched" };
    const row = mergeGtcFacts(initial, facts);
    expect(row).toMatchObject({ matched: "29.260001", principal: "14.9226", fee: "0", complete: true, terminal: true, open: "0", error: "" });
    expect(row.cancel).toMatchObject({ state: "acknowledged", message: "原单已撮合结束，无可取消挂单；已成交部分保留" });
    expect(gtcCanCancel(row)).toBe(false);
    const replay = structuredClone(facts);
    replay.fills[1]!.price += "00";
    expect(mergeGtcFacts(row, replay)).toMatchObject({ principal: "14.9226", matched: "29.260001", error: "" });
    replay.fills[1]!.price = "0.9";
    expect(()=>mergeGtcFacts(row, replay)).toThrow("成本与成交金额不一致");
  });
  it.each(["NaN", "-0.5", "5e-1", "", undefined])("rejects malformed fill prices %s", (price) => {
    expect(() => gtcTradeFills({ ...trade, maker_orders: [{ ...trade.maker_orders[0]!, price }] }, plan, "order")).toThrow("成交价格");
  });
  it("keeps exact maker shares but does not assume zero builder fees", () => {
    const fills = gtcTradeFills(trade, plan, "order"); expect(fills).toHaveLength(1);
    expect(fills[0]).toMatchObject({ role: "MAKER", shares: "3", fee: null, key: "t:order" });
  });
  it("taker uses own size but current market proof is not an actual cost receipt", () => {
    const fills = gtcTradeFills({ ...trade, taker_order_id: "order", side: "BUY", size: "2", fee_rate_bps: "1000", maker_orders: [] }, plan, "order");
    expect(fills[0]).toMatchObject({ role: "TAKER", shares: "2", fee: null });
  });
  it.each(["0", "1000", undefined])("does not infer actual cost from market proof or legacy trade bps %s", (fee_rate_bps) => {
    const fills = gtcTradeFills({ ...trade, taker_order_id: "order", side: "BUY", size: "9.29", price: "0.78", fee_rate_bps, maker_orders: [] }, { ...plan, feeProof: { ...plan.feeProof!, rate: "0.05" } }, "order");
    expect(fills[0]?.fee).toBeNull();
  });
  it("does not assume zero taker fees without a valid market proof", () => {
    const fills = gtcTradeFills({ ...trade, taker_order_id: "order", side: "BUY", size: "2", maker_orders: [] }, { ...plan, feeProof: undefined } as unknown as GtcPlan, "order");
    expect(fills[0]?.fee).toBeNull();
  });
  it("rejects foreign asset or side even when order id matches", () => {
    expect(() => gtcTradeFills({ ...trade, maker_orders: [{ ...trade.maker_orders[0]!, side: "SELL" }] }, plan, "order")).toThrow();
  });
  it("builds a fixed-size GTC with postOnly=false; never sends during preparation", async () => {
    const prepared = await prepareGtcBuy({} as never, { betId: "condition" } as never);
    expect(mocks.build).toHaveBeenCalledWith(expect.objectContaining({ size: 10 }), expect.anything(), 2);
    expect(prepared).toMatchObject({ shares: "10", maxPrincipal: "5", allInBudget: "5" });
    expect(prepared).not.toHaveProperty("feeProof");
    expect(mocks.market).not.toHaveBeenCalled();
    expect(mocks.json).toHaveBeenCalledWith(expect.anything(), "api", "GTC", false, false);
    expect(mocks.submit).not.toHaveBeenCalled(); expect(mocks.consume).not.toHaveBeenCalled();
    await prepared.submit(); expect(mocks.consume).toHaveBeenCalledTimes(1); expect(mocks.submit).toHaveBeenCalledTimes(1);
  });
  it("never consumes or posts the original order when submission preparation fails", async () => {
    const input = preparation();
    input.prepareSubmit = async () => { throw new Error("clock unavailable"); };
    const prepared = await buildPreparedGtcBuy({} as never, {} as never, input as never);
    await expect(prepared.submit()).resolves.toMatchObject({ success: false, pmSubmitNotSent: true, errorMsg: "clock unavailable" });
    expect(mocks.consume).not.toHaveBeenCalled(); expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("concurrent readiness calls still consume and submit the original signed body only once", async () => {
    const input = preparation(); let consumed = false;
    input.consume = () => {
      if (consumed) throw new Error("already consumed");
      consumed = true;
    };
    const prepared = await buildPreparedGtcBuy({} as never, {} as never, input as never);
    const attempts = await Promise.allSettled([prepared.submit(), prepared.submit()]);
    expect(attempts.every(attempt => attempt.status === "fulfilled")).toBe(true);
    expect(attempts.filter(attempt => attempt.status === "fulfilled" && attempt.value?.pmSubmitNotSent)).toHaveLength(1);
    expect(mocks.submit).toHaveBeenCalledOnce(); expect(mocks.build).toHaveBeenCalledOnce();
  });
  it.each([{}, { fd: { r: 0.5, e: 1, to: true } }, new Error("fee lookup unavailable")])("fee availability or rate does not affect preparation: %s", async (market) => {
    if (market instanceof Error)
      mocks.market.mockRejectedValue(market);
    else mocks.market.mockResolvedValue(market);
    const prepared = await prepareGtcBuy({} as never, { betId: "condition" } as never);
    expect(prepared.shares).toBe("10"); expect(mocks.market).not.toHaveBeenCalled();
    await prepared.submit(); expect(mocks.submit).toHaveBeenCalledOnce();
  });
  it.each([[2.5, 0.5, "5"], [3, 0.6, "5"], [1.29, 0.258, "5"], [2.99, 0.5, "5.98"]])("uses the principal budget %s at limit %s without a fee reserve", async (budget, price, shares) => {
    const input = preparation(); input.data.apiBetMoney = budget as number; input.data.limitPrice = price as number;
    const prepared = await buildPreparedGtcBuy({} as never, { betId: "condition" } as never, input as never);
    expect(prepared.shares).toBe(shares); expect(Number(prepared.maxPrincipal)).toBeLessThanOrEqual(budget as number);
    expect(mocks.market).not.toHaveBeenCalled();
  });
  it("still blocks insufficient principal before signing", async () => {
    const input = preparation(); input.data.apiBetMoney = 2.49;
    await expect(buildPreparedGtcBuy({} as never, {} as never, input as never)).rejects.toThrow("下单金额低于最小份数");
    expect(mocks.build).not.toHaveBeenCalled(); expect(mocks.submit).not.toHaveBeenCalled();
  });
  it.each([{ makerAmount: "5000001", takerAmount: "10000000" }, { makerAmount: "5000000", takerAmount: "9990000" }])("rejects a signed principal or quantity outside the frozen plan", async (signed) => {
    mocks.build.mockResolvedValueOnce(signed);
    await expect(prepareGtcBuy({} as never, {} as never)).rejects.toThrow("预算越界");
    expect(mocks.submit).not.toHaveBeenCalled();
  });
  it("reads official all-in cash only after exact own taker fills", async () => {
    mocks.market.mockResolvedValue(activityPage(9.29,.78,7.4));
    mocks.getOrder.mockResolvedValue(null);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "9.29", price: "0.78", maker_orders: [] }], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, { ...plan, shares: "9.29", feeProof: undefined }, "order", 1);
    expect(facts.fills[0]).toMatchObject({cost:"7.4",fee:"0.1538"}); expect(facts.complete).toBe(true);
    expect(mocks.market).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("/v2/activity?"));
  });
  it.each([{}, { fd: { r: 0.05, e: 2, to: true } },
    ...["", " ", false, true, [], {}].map(r => ({ fd: { r, e: 1, to: true } })),
    ...[true, " ", []].map(e => ({ fd: { r: 0.05, e, to: true } })),
    new Error("fee lookup unavailable")])("unknown post-fill fees stay unknown without losing confirmed fills: %s", async (market) => {
    if (market instanceof Error)
      mocks.market.mockRejectedValue(market);
    else mocks.market.mockResolvedValue(market);
    mocks.getOrder.mockResolvedValue(null);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "10", maker_orders: [] }], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, { ...plan, feeProof: undefined }, "order", 1);
    expect(facts.fills[0]).toMatchObject({ shares: "10", fee: null, status: "CONFIRMED" });
    expect(facts.complete).toBe(true); expect(mocks.market).toHaveBeenCalledOnce();
  });
  it("maker fills also obtain actual costs from activity", async () => {
    mocks.getOrder.mockResolvedValue(null); mocks.trades.mockResolvedValue({ data: [trade], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, { ...plan, feeProof: undefined }, "order", 1);
    expect(facts.fills[0]).toMatchObject({cost:"1.5",fee:"0"}); expect(mocks.market).toHaveBeenCalledOnce();
  });
  it("missing order is not interpreted as rejected or zero", async () => {
    mocks.getOrder.mockResolvedValue(null); mocks.trades.mockResolvedValue({ data: [], next_cursor: "LTE=" });
    expect(await readGtcFacts({} as never, plan, "order", 1)).toMatchObject({ order: null, fills: [], complete: false, error: "GTC 本次原单查询未返回记录" });
  });
  it.each([null, new Error("order read timeout")])("full confirmed exact-order trades remain verifiable when order read returns %s", async (result) => {
    if (result instanceof Error)
      mocks.getOrder.mockRejectedValue(result);
    else mocks.getOrder.mockResolvedValue(result);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "10", maker_orders: [] }], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, plan, "order", 1);
    expect(facts).toMatchObject({ complete: true, order: { id: "order", original: "10", matched: "10", status: "MATCHED", source: "confirmed-trades" } });
    expect(facts.error).toBeUndefined(); expect(facts.fills[0]?.fee).toBeNull();
  });
  it.each(["MATCHED", "MINED", "FAILED"])("does not infer terminal full confirmation from %s trades", async (status) => {
    mocks.getOrder.mockResolvedValue(null);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "10", status, maker_orders: [] }], next_cursor: "LTE=" });
    expect(await readGtcFacts({} as never, plan, "order", 1)).toMatchObject({ order: null, complete: false });
  });
  it.each(["TRADE_STATUS_MATCHED", "TRADE_STATUS_MATCHED_NOT_BROADCASTED", "TRADE_STATUS_MINED", "TRADE_STATUS_RETRYING", "TRADE_STATUS_FAILED"])("does not infer full confirmation from prefixed intermediate or failed status %s", async (status) => {
    mocks.getOrder.mockResolvedValue(null);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "10", status, maker_orders: [] }], next_cursor: "LTE=" });
    expect(await readGtcFacts({} as never, plan, "order", 1)).toMatchObject({ order: null, complete: false });
  });
  it("reconciles prefixed matched fills, then removes a prefixed failed fill from totals", async () => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: "3", status: "CANCELED", associate_trades: ["t"] });
    mocks.trades.mockResolvedValue({ data: [{ ...trade, status: "TRADE_STATUS_MATCHED" }], next_cursor: "LTE=" });
    const initial = createGtcExecution("execution", "owner", "wallet", "maker", { ...plan, orderHash: "order" }, 1);
    const matched = mergeGtcFacts(initial, await readGtcFacts({} as never, plan, "order", 1));
    expect(matched).toMatchObject({ matched: "3", principal: "1.5", complete: true, fills: { "t:order": { status: "MATCHED" } } });
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: "0", status: "CANCELED", associate_trades: ["t"] });
    mocks.trades.mockResolvedValue({ data: [{ ...trade, status: "TRADE_STATUS_FAILED", last_update: "1001" }], next_cursor: "LTE=" });
    expect(mergeGtcFacts(matched, await readGtcFacts({} as never, plan, "order", 1)))
      .toMatchObject({ matched: "0", principal: "0", complete: true, fills: { "t:order": { status: "FAILED" } } });
  });
  it("can prove a full fill with prefixed confirmed trades when the order read is missing", async () => {
    mocks.getOrder.mockResolvedValue(null);
    mocks.trades.mockResolvedValue({ data: [{ ...trade, taker_order_id: "order", side: "BUY", size: "10", status: "TRADE_STATUS_CONFIRMED", maker_orders: [] }], next_cursor: "LTE=" });
    expect(await readGtcFacts({} as never, plan, "order", 1)).toMatchObject({ complete: true,
      order: { status: "MATCHED", source: "confirmed-trades", matched: "10" }, fills: [{ status: "CONFIRMED" }] });
  });
  it("keeps confirmed partial fills while a missing order still leaves remainder unknown", async () => {
    mocks.getOrder.mockResolvedValue(null); mocks.trades.mockResolvedValue({ data: [trade], next_cursor: "LTE=" });
    const facts = await readGtcFacts({} as never, plan, "order", 1);
    expect(facts.complete).toBe(false); expect(facts.fills[0]?.shares).toBe("3"); expect(facts.order).toBeNull();
  });
  it("queries every page and ignores unrelated orders", async () => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: "3", status: "LIVE", associate_trades: ["t"] });
    mocks.trades.mockResolvedValueOnce({ data: [], next_cursor: "next" }).mockResolvedValueOnce({ data: [trade], next_cursor: "LTE=" });
    const result = await readGtcFacts({} as never, plan, "order", 100000);
    expect(mocks.trades).toHaveBeenCalledTimes(2); expect(result.complete).toBe(true); expect(result.fills[0]?.shares).toBe("3");
  });
  it("repeating cursor does not silently truncate trades", async () => {
    mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", status: "LIVE" }); mocks.trades.mockResolvedValue({ data: [], next_cursor: "MA==" });
    await expect(readGtcFacts({} as never, plan, "order", 1)).rejects.toThrow("游标重复");
  });
});

it.each([{}, { associate_trades: null }, { associate_trades: [] }])("keeps GTC maker fills without linked IDs %j", async patch => {
  mocks.getOrder.mockResolvedValue({ id: "order", asset_id: "token", side: "BUY", original_size: "10", size_matched: "3", status: "LIVE", ...patch });
  mocks.trades.mockResolvedValue({ data: [trade], next_cursor: "LTE=" });
  const facts = await readGtcFacts({} as never, plan, "order", 100000);
  expect(facts).toMatchObject({ complete: true, order: { matched: "3", tradeIds: [] }, fills: [{ tradeId: "t", shares: "3" }] });
});
