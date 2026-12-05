import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ raw: null, calls: [], readError: null, writeError: null, persist: true }));
vi.mock("@changmen/storage/json_file_store", () => ({
  readJsonFile(name, fallback) { state.calls.push(["read", name, fallback]); if (state.readError) throw state.readError; return state.raw; },
  writeJsonFile(name, value) { state.calls.push(["write", name, value]); if (state.writeError) throw state.writeError; if (state.persist) state.raw = value; },
}));
import * as hub from "../esport-api/market_hub_route.js";
const ORIGIN = "https://ws.changmen.fun";
beforeEach(() => { state.raw = null; state.calls = []; state.readError = state.writeError = null; state.persist = true; vi.stubEnv("MARKET_HUB_PRIMARY_USERS", undefined); vi.stubEnv("MARKET_HUB_PRIMARY_ORIGIN", undefined); vi.stubEnv("MARKET_HUB_SECONDARY_ORIGIN", undefined); vi.spyOn(Date, "now").mockReturnValue(1234); });
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("market hub config legacy precedence and persistence", () => {
  it("keeps frozen constants, single origin and fresh default user arrays", () => {
    expect(Object.isFrozen(hub.MARKET_HUB_ALLOWED_ORIGINS)).toBe(true);
    expect(Object.isFrozen(hub.MARKET_HUB_DEFAULT_PRIMARY_USERS)).toBe(true);
    const first = hub.getMarketHubRouteConfig(), second = hub.getMarketHubRouteConfig();
    expect(first).toEqual({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: ["gb11", "gb12", "gb13", "gb14", "gb15"], defaultHub: "primary" });
    expect(first.primaryUsers).not.toBe(second.primaryUsers);
  });
  it("normalizes allowed URL hostnames with the existing port/path behavior", () => {
    for (const value of [ORIGIN, ` ${ORIGIN}/// `, "https://WS.CHANGMEN.FUN:8443/path?q=1", "https://user:fixture@ws.changmen.fun/path"]) expect(hub.normalizeMarketHubOrigin(value)).toBe(ORIGIN);
    for (const value of [null, false, 0, "", "http://ws.changmen.fun", "wss://ws.changmen.fun", "https://ws.changmen.fun.evil.example", "https://ws.changmen.fun.", "invalid"]) expect(hub.normalizeMarketHubOrigin(value)).toBeNull();
  });
  it("preserves String coercion before URL catch and does not catch coercion failures", () => {
    expect(hub.normalizeMarketHubOrigin({ toString: () => ORIGIN })).toBe(ORIGIN);
    const error = Error("fixture String");
    expect(() => hub.normalizeMarketHubOrigin({ toString() { throw error; } })).toThrow(error);
  });
  it("parses delimited strings but keeps each array element as a single name", () => {
    expect(hub.parseMarketHubUserList(" ALICE,bob;Alice\nCAROL ")).toEqual(["alice", "bob", "carol"]);
    expect(hub.parseMarketHubUserList([" A,B ", null, undefined, 0, false, "A,B", {}])).toEqual(["a,b", "0", "false", "[object object]"]);
    for (const value of [undefined, null, 7, false, {}]) expect(hub.parseMarketHubUserList(value)).toBeNull();
    expect(hub.parseMarketHubUserList("")).toEqual([]);
    expect(() => hub.parseMarketHubUserList(new Array(1))).toThrow(TypeError);
  });
  it("keeps explicit empty file users ahead of environment users", () => {
    vi.stubEnv("MARKET_HUB_PRIMARY_USERS", "env-user");
    state.raw = { primaryUsers: [], defaultHub: "secondary", updatedAt: "12" };
    expect(hub.getMarketHubRouteConfig()).toEqual({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: [], defaultHub: "secondary", updatedAt: 12 });
    state.raw.primaryUsers = null;
    expect(hub.getMarketHubRouteConfig().primaryUsers).toEqual(["env-user"]);
    state.raw.primaryUsers = " FileUser ";
    expect(hub.getMarketHubRouteConfig().primaryUsers).toEqual(["fileuser"]);
  });
  it("falls back for non-object or array file values and re-reads current environment", () => {
    for (const value of [null, undefined, false, 1, "raw", []]) {
      state.raw = value; vi.stubEnv("MARKET_HUB_PRIMARY_USERS", "one");
      expect(hub.getMarketHubRouteConfig().primaryUsers).toEqual(["one"]);
    }
    vi.stubEnv("MARKET_HUB_PRIMARY_USERS", "two"); expect(hub.getMarketHubRouteConfig().primaryUsers).toEqual(["two"]);
    vi.stubEnv("MARKET_HUB_PRIMARY_USERS", ""); expect(hub.getMarketHubRouteConfig().primaryUsers).toEqual([]);
  });
  it("retains exact defaultHub comparison and positive numeric timestamps", () => {
    for (const updatedAt of [1, "12", Infinity]) { state.raw = { defaultHub: "Secondary", updatedAt }; expect(hub.getMarketHubRouteConfig()).toMatchObject({ defaultHub: "primary", updatedAt: Number(updatedAt) }); }
    for (const updatedAt of [0, -1, null, undefined, "bad"]) { state.raw = { updatedAt }; expect(hub.getMarketHubRouteConfig()).not.toHaveProperty("updatedAt"); }
  });
  it("resolves users only after reading config and applies original name coercion", () => {
    state.raw = { primaryUsers: ["alice"], defaultHub: "secondary" };
    for (const user of [" ALICE ", "other", null, 0, false, {}]) expect(hub.resolveMarketHubOriginForUser(user)).toBe(ORIGIN);
    state.readError = Error("read");
    expect(() => hub.resolveMarketHubOriginForUser({ toString() { throw Error("must read first"); } })).toThrow(state.readError);
  });
  it("saves explicit fields in the original order then returns a fresh file read", () => {
    const result = hub.saveMarketHubRouteConfig({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: [" A ", "a"], defaultHub: "secondary" });
    expect(state.calls.map(call => call[0])).toEqual(["write", "read"]);
    expect(Object.keys(state.calls[0][2])).toEqual(["primaryOrigin", "secondaryOrigin", "primaryUsers", "defaultHub", "updatedAt"]);
    expect(result).toEqual({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: ["a"], defaultHub: "secondary", updatedAt: 1234 });
    expect(result).not.toBe(state.raw); expect(result.primaryUsers).not.toBe(state.raw.primaryUsers);
  });
  it("reads missing origin and users independently before write and readback", () => {
    state.raw = { primaryUsers: ["old"], defaultHub: "secondary" };
    const result = hub.saveMarketHubRouteConfig();
    expect(state.calls.map(call => call[0])).toEqual(["read", "read", "read", "write", "read"]);
    expect(result).toMatchObject({ primaryUsers: ["old"], defaultHub: "primary", updatedAt: 1234 });
  });
  it("distinguishes null users from undefined and preserves validation precedence", () => {
    expect(() => hub.saveMarketHubRouteConfig({ primaryUsers: null })).toThrow("primaryUsers 无效");
    expect(state.calls.every(call => call[0] === "read")).toBe(true);
    expect(() => hub.saveMarketHubRouteConfig({ primaryOrigin: "https://bad.example", secondaryOrigin: ORIGIN, get primaryUsers() { throw Error("must skip"); } })).toThrow("非法 Market hub origin（仅允许 ws.changmen.fun）");
    expect(() => hub.saveMarketHubRouteConfig(null)).toThrow(TypeError);
  });
  it("propagates storage failures and uses readback rather than the constructed write value", () => {
    state.writeError = Error("write");
    expect(() => hub.saveMarketHubRouteConfig({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: [] })).toThrow(state.writeError);
    expect(state.calls.map(call => call[0])).toEqual(["write"]);
    state.calls = []; state.writeError = null; state.persist = false;
    expect(hub.saveMarketHubRouteConfig({ primaryOrigin: ORIGIN, secondaryOrigin: ORIGIN, primaryUsers: ["new"] }).primaryUsers).toEqual(["gb11", "gb12", "gb13", "gb14", "gb15"]);
  });
});
