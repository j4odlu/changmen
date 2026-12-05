import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock("../esport-api/market_hub_route.js", () => ({ getMarketHubRouteConfig: state.get, saveMarketHubRouteConfig: state.save }));
import { getAdminMarketHubRoute as read, saveAdminMarketHubRoute as save } from "./admin_market_hub.js";
beforeEach(() => { vi.resetAllMocks(); });

describe("admin market hub compatibility boundary", () => {
  it("retains the existing optional caller behavior for reads", () => {
    const result = {}; state.get.mockReturnValue(result);
    for (const caller of [undefined, null, false, 0, "", { role: "admin" }, { is_admin: 1 }]) expect(read(caller)).toBe(result);
    expect(state.get).toHaveBeenCalledTimes(7);
  });
  it("rejects truthy non-admin read callers and all non-admin writes", () => {
    for (const caller of [{}, { role: "leader" }, { role: "user" }, { role: "Admin" }, { isAdmin: "true" }, "admin"]) expect(() => read(caller)).toThrow("无管理员权限");
    for (const caller of [undefined, null, false, 0, "", {}, { role: "leader" }]) expect(() => save({}, caller)).toThrow("无管理员权限");
    expect(state.get).not.toHaveBeenCalled(); expect(state.save).not.toHaveBeenCalled();
  });
  it("passes the same body and result references without normalization", () => {
    const body = Object.freeze({ primaryUsers: [] }), result = {};
    state.save.mockReturnValue(result);
    expect(save(body, { isAdmin: true })).toBe(result);
    expect(state.save.mock.calls[0][0]).toBe(body);
    save(null, { role: "admin" }); expect(state.save).toHaveBeenLastCalledWith(null);
    save(undefined, { role: "admin" }); expect(state.save).toHaveBeenLastCalledWith({});
  });
  it("checks write authorization before reading the body and keeps errors unchanged", () => {
    const body = new Proxy({}, { get() { throw Error("must not inspect body"); } });
    expect(() => save(body, null)).toThrow("无管理员权限");
    const error = Error("storage"); state.get.mockImplementation(() => { throw error; }); state.save.mockImplementation(() => { throw error; });
    expect(() => read()).toThrow(error); expect(() => save({}, { role: "admin" })).toThrow(error);
  });
});
