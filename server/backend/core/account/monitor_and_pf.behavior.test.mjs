import { beforeEach, describe, expect, it, vi } from "vitest";
const read = vi.hoisted(() => vi.fn());
vi.mock("@changmen/db", async () => ({ ...await import("@changmen/db/order_link_filter.js"), fetchOrdersByPlayerStrict: read }));
import { listRayMonitorOrders } from "./ray_monitor_orders.js";
import * as pf from "./admin_pf.js";
const removedMessage = "PredictFun 会员中转已下线：不再开通 house 账号、充值或 Changmencodefee。请等待自有账号下注接入。";
const endpoints = [
  ["listAdminPredictFunMembers", caller => [caller]],
  ["getAdminPredictFunFeeConfig", caller => [caller]],
  ["saveAdminPredictFunFeeConfig", (caller, ignored = {}) => [ignored, caller]],
  ["ensurePredictFunHouseAccount", (caller, ignored = "u") => [ignored, caller]],
  ["rechargeAdminPredictFunMember", (caller, ignored = {}) => [ignored, ignored, ignored, caller]],
  ["listAdminPredictFunMoneyLogs", (caller, ignored = {}) => [ignored, ignored, ignored, caller]],
  ["listAdminPredictFunMemberOrders", (caller, ignored = {}) => [ignored, ignored, caller]],
];
beforeEach(() => { read.mockReset().mockResolvedValue([]); });
describe("retired PF membership compatibility", () => {
  it.each(endpoints)("%s rejects an administrator with the unchanged removal message", async (name, args) => {
    expect(pf.PF_MEMBERSHIP_REMOVED_MSG).toBe(removedMessage);
    await expect(pf[name](...args({ role: "admin" }))).rejects.toThrow(removedMessage);
    expect(read).not.toHaveBeenCalled();
  });
  it.each(endpoints)("%s rejects nonadministrators before reading ignored inputs", async (name, args) => {
    const ignored = new Proxy({}, { get() { throw Error("ignored input read"); } });
    await expect(pf[name](...args({ role: "leader" }, ignored))).rejects.toThrow("无管理员权限");
    expect(read).not.toHaveBeenCalled();
  });
  it("keeps absent and falsy callers on the existing removed-feature error path", async () => {
    for (const [name, args] of endpoints) {
      await expect(pf[name]()).rejects.toThrow(removedMessage);
      for (const caller of [undefined, null, false, 0, ""]) await expect(pf[name](...args(caller))).rejects.toThrow(removedMessage);
    }
  });
  it("retains unified boolean and numeric admin flags without coercing string flags", async () => {
    for (const caller of [{ isAdmin: true }, { is_admin: 1 }, { role: "ADMIN" }, { isAdmin: "true" }, { is_admin: "1" }])
      await expect(pf.listAdminPredictFunMembers(caller)).rejects.toThrow(caller.isAdmin === true || caller.is_admin === 1 ? removedMessage : "无管理员权限");
  });
  it("returns rejected promises and never evaluates retired body or account inputs", async () => {
    const ignored = new Proxy({}, { get() { throw Error("ignored input read"); } });
    for (const [name, args] of endpoints) {
      let result; expect(() => { result = pf[name](...args({ role: "admin" }, ignored)); }).not.toThrow();
      expect(result).toBeInstanceOf(Promise); await expect(result).rejects.toThrow(removedMessage);
    }
  });
});
describe("RAY monitor read compatibility", () => {
  it("forwards exact original ID array identity, spacing, duplicates and order", async () => {
    const ids = Object.freeze([" original ", "original", " original "]); await listRayMonitorOrders(7, "u", ids);
    expect(read).toHaveBeenCalledWith(7, "u", { rayMonitorOrderIds: ids }); expect(read.mock.calls[0][2].rayMonitorOrderIds).toBe(ids);
  });
  it("keeps default, empty and sparse ID batches as database reads", async () => {
    await listRayMonitorOrders(7, "u"); const empty = [], sparse = new Array(3); await listRayMonitorOrders(7, "u", empty); await listRayMonitorOrders(7, "u", sparse);
    expect(read).toHaveBeenCalledTimes(3); expect(read.mock.calls[0][2]).toEqual({ rayMonitorOrderIds: [] }); expect(read.mock.calls[1][2].rayMonitorOrderIds).toBe(empty); expect(read.mock.calls[2][2].rayMonitorOrderIds).toBe(sparse);
  });
  it("accepts exactly 1000 IDs and rejects longer lists before element access", async () => {
    const ids = Array(1000).fill("o"); await listRayMonitorOrders(7, "u", ids); expect(read).toHaveBeenCalledTimes(1); read.mockClear();
    const oversized = new Array(1001); Object.defineProperty(oversized, 0, { get() { throw Error("element read"); } }); await expect(listRayMonitorOrders(7, "u", oversized)).rejects.toThrow("RAY 监控原单号列表无效"); expect(read).not.toHaveBeenCalled();
  });
  it("rejects invalid arrays, whitespace, boxed strings and nonstring IDs before reading", async () => {
    for (const ids of [null, {}, "id", new Set(["id"]), [""], ["\t\n"], [new String("id")], [0], [undefined], [Symbol("id")]]) await expect(listRayMonitorOrders(7, "u", ids)).rejects.toThrow("RAY 监控原单号列表无效"); expect(read).not.toHaveBeenCalled();
  });
  it("propagates array accessor failures without invoking the database", async () => {
    const failure = Error("ID getter"), ids = ["o"]; Object.defineProperty(ids, 0, { get() { throw failure; } }); await expect(listRayMonitorOrders(7, "u", ids)).rejects.toBe(failure); expect(read).not.toHaveBeenCalled();
  });
  it("forwards owner and player arguments without adding conversion or validation", async () => {
    const player = {}, user = {}; await listRayMonitorOrders(player, user, []); expect(read.mock.calls[0][0]).toBe(player); expect(read.mock.calls[0][1]).toBe(user);
  });
  it("uses shared client projection and keeps PF fee scrubbing and RAY internal IDs", async () => {
    read.mockResolvedValue([{ order_id: "ray", provider: "RAY", raw: { rayInternalOrderId: " internal ", token: "secret" } }, { order_id: "pf", provider: "PredictFun", money: 99, raw: { pfSide: "sell", pfBuyOrderId: "buy", pfShares: 5, pfFeeUsdt: 2, pfFillCostUsdt: 3 } }]);
    const result = await listRayMonitorOrders(7, "u"); expect(result[0].RayInternalOrderId).toBe("internal"); expect(result[1]).toMatchObject({ OrderID: "pf", Money: 0, PfShares: 5 }); for (const key of ["PfFeeUsdt", "PfFillCostUsdt"]) expect(Object.hasOwn(result[1], key)).toBe(false); expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("preserves database response order, duplicates and sparse slots", async () => {
    const rows = new Array(4); rows[0] = { order_id: "second", raw: {} }; rows[2] = { order_id: "first", raw: {} }; rows[3] = rows[0]; read.mockResolvedValue(rows);
    const result = await listRayMonitorOrders(7, "u"); expect(result.map(r => r.OrderID)).toEqual(["second", , "first", "second"]); expect(Object.hasOwn(result, 1)).toBe(false); expect(result[0]).not.toBe(result[3]);
  });
  it("propagates strict database rejection with the original error object", async () => {
    const failure = Error("read failure"); read.mockRejectedValue(failure); await expect(listRayMonitorOrders(7, "u")).rejects.toBe(failure);
  });
  it("keeps malformed database results and invalid row failures visible", async () => {
    for (const rows of [null, {}, [null]]) { read.mockResolvedValue(rows); await expect(listRayMonitorOrders(7, "u")).rejects.toBeInstanceOf(TypeError); }
  });
});
