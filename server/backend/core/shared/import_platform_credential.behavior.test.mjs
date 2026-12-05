import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ data: {}, ids: [], calls: [], catalogError: null, readError: null, seedError: null, writeError: null }));
vi.mock("@changmen/storage/paths", () => ({ ESPORT_DATA_DIR: "fixture-storage" }));
vi.mock("@changmen/storage/game_catalog", () => ({ getActivePlatformGameIds(provider) { state.calls.push(["catalog", provider]); if (state.catalogError) throw state.catalogError; return state.ids; } }));
vi.mock("@changmen/storage/platform_storage", () => ({ ensureDefaultJsonFiles() { state.calls.push(["seed"]); if (state.seedError) throw state.seedError; } }));
vi.mock("@changmen/storage/json_file_store", () => ({
  readJsonFile(name, fallback) { state.calls.push(["read", name, fallback]); if (state.readError) throw state.readError; return state.data; },
  writeJsonFile(name, data) { state.calls.push(["write", name, data]); if (state.writeError) throw state.writeError; },
}));
import { importPlatformCredential as importCredential, readPlatformsFile, writePlatformsFile, PLATFORMS_FILE } from "./import_platform_credential.js";
const encode = value => Buffer.from(JSON.stringify({ provider: "OB", gateway: ["new", "backup"], token: "fixture", ...value })).toString("base64");
beforeEach(() => { state.data = {}; state.ids = []; state.calls = []; state.catalogError = state.readError = state.seedError = state.writeError = null; vi.spyOn(Date, "now").mockReturnValue(1234); });

describe("platform credential import legacy persistence behavior", () => {
  it("parses before storage reads and preserves read/catalog/seed/write ordering", () => {
    expect(() => importCredential("invalid-fixture")).toThrow();
    expect(state.calls).toEqual([]);
    const result = importCredential(encode({ referer: "ref", userAgent: "agent" }));
    expect(state.calls.map(call => call[0])).toEqual(["read", "catalog", "seed", "write"]);
    expect(result).toEqual({ provider: "OB", entry: { gateway: "new", token: "fixture", referer: "ref", provider: "OB", updatedAt: 1234, userAgent: "agent", betName: ".*" }, file: PLATFORMS_FILE });
    expect(result.entry).toBe(state.data.OB);
    expect(state.calls[3][2]).toBe(state.data);
  });
  it("merges previous settings, uses first gateway and preserves absent userAgent", () => {
    const sibling = {}, nested = {}, previous = { gateway: "old", token: "old-token", betName: "", userAgent: "old-agent", cookie: "cookie", nested };
    state.data = { OB: previous, PB: sibling };
    const result = importCredential(encode({ referer: "", userAgent: "" }));
    expect(result.entry).toMatchObject({ gateway: "new", referer: "new", userAgent: "old-agent", betName: "", cookie: "cookie", nested });
    expect(result.entry).not.toBe(previous);
    expect(result.entry.nested).toBe(nested);
    expect(state.data.PB).toBe(sibling);
    expect(previous.gateway).toBe("old");
  });
  it("keeps provider spelling and original per-provider default betName values", () => {
    for (const [provider, betName] of [["RAY", "^获胜者$"], ["TF", "^获胜者$"], ["PB", ".*"], ["OB", ".*"], ["XBet", ".*"], ["IM", ".*"], ["IA", "([全场].+获胜$)|([地图\\d].+获胜者$)"], ["ray", ".*"], [" RAY ", ".*"]]) {
      expect(importCredential(encode({ provider })).entry.betName).toBe(betName);
    }
  });
  it("retains nullish betName priority and existing truthy games length", () => {
    const games = ["old"], entry = { betName: false, games };
    state.data = { OB: entry }; state.ids = [1, 2];
    expect(importCredential(encode({})).entry).toMatchObject({ betName: false, games });
    expect(state.data.OB.games).toBe(games);
    state.data = { OB: { games: [] } };
    expect(importCredential(encode({})).entry.games).toEqual(["1", "2"]);
    state.data = { OB: { games: "raw-legacy" } };
    expect(importCredential(encode({})).entry.games).toBe("raw-legacy");
  });
  it("keeps previous games when catalog is empty or throws", () => {
    state.data = { OB: { games: ["old"] } };
    expect(importCredential(encode({})).entry.games).toEqual(["old"]);
    state.catalogError = Error("catalog");
    expect(importCredential(encode({})).entry.games).toEqual(["old"]);
    state.data = {};
    expect(importCredential(encode({})).entry).not.toHaveProperty("games");
  });
  it("adds PB cookie only when the merged cookie is undefined", () => {
    expect(importCredential(encode({ provider: "PB" })).entry.cookie).toBe("");
    for (const cookie of [null, false, 0, "", "cookie"]) {
      state.data = { PB: { cookie } };
      expect(importCredential(encode({ provider: "PB" })).entry.cookie).toBe(cookie);
    }
    expect(importCredential(encode({ provider: "pb" })).entry).not.toHaveProperty("cookie");
  });
  it("does not add a new guard for inherited provider names", () => {
    const result = importCredential(encode({ provider: "constructor" }));
    expect(result.entry).not.toHaveProperty("betName");
    expect(Object.hasOwn(state.data, "constructor")).toBe(true);
  });
  it("preserves falsy file fallback and raw read/write API behavior", () => {
    for (const value of [null, undefined, false, 0, ""]) { state.data = value; expect(readPlatformsFile()).toEqual({}); }
    state.data = "raw"; expect(readPlatformsFile()).toBe("raw");
    state.calls = []; writePlatformsFile(null);
    expect(state.calls).toEqual([["seed"], ["write", "platforms", null]]);
  });
  it("propagates read and seed failures with the existing mutation timing", () => {
    state.readError = Error("read"); expect(() => importCredential(encode({}))).toThrow(state.readError);
    expect(state.calls.map(call => call[0])).toEqual(["read"]);
    state.readError = null; state.calls = []; state.seedError = Error("seed");
    expect(() => importCredential(encode({}))).toThrow(state.seedError);
    expect(state.data.OB.token).toBe("fixture");
    expect(state.calls.map(call => call[0])).toEqual(["read", "catalog", "seed"]);
  });
  it("propagates write failures after updating the read map in memory", () => {
    state.writeError = Error("write");
    expect(() => importCredential(encode({}))).toThrow(state.writeError);
    expect(state.data.OB.gateway).toBe("new");
    expect(state.calls.map(call => call[0])).toEqual(["read", "catalog", "seed", "write"]);
  });
});
