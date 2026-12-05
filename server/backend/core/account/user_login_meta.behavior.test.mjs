import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ persist: vi.fn() }));
vi.mock("@changmen/db/profile_metadata.js", () => ({ recordUserLoginMetadata: h.persist }));
import { readPreferences, PROFILE_META_PREFERENCE_KEYS, normalizeClientIp, lastLoginFieldsFromProfile, recordUserLastLogin } from "./user_login_meta.js";
beforeEach(() => { vi.resetAllMocks(); h.persist.mockResolvedValue(true); });
afterEach(() => vi.restoreAllMocks());

describe("login metadata normalization and persistence behavior", () => {
  it("returns object preferences by reference including inherited values and object instances", () => {
    for (const prefs of [{ keep: true }, Object.create({ lastLoginIp: "inherited" }), new Date(0), Object.create(null)]) expect(readPreferences({ preferences: prefs })).toBe(prefs);
  });
  it("creates fresh defaults for missing, primitive and array preferences without modifying the row", () => {
    for (const prefs of [undefined, null, [], "legacy", 0, false, () => {}]) { const row = { preferences: prefs }, first = readPreferences(row), second = readPreferences(row); expect(first).toEqual({}); expect(first).not.toBe(second); expect(row.preferences).toBe(prefs); }
    expect(readPreferences(null)).toEqual({}); expect(readPreferences(undefined)).toEqual({});
  });
  it("reads preferences once and preserves login-field access/coercion order", () => {
    const trace = [], prefs = { get lastLoginIp() { trace.push("ip"); return { toString() { trace.push("ip String"); return " raw ip "; } }; }, get lastLoginAt() { trace.push("time"); return { valueOf() { trace.push("time Number"); return -1; } }; } };
    const row = { get preferences() { trace.push("preferences"); return prefs; } }; expect(lastLoginFieldsFromProfile(row)).toEqual({ lastLoginIp: " raw ip ", lastLoginAt: -1 }); expect(trace).toEqual(["preferences", "ip", "ip String", "time", "time Number"]);
  });
  it("keeps truthy String and Number conversions without trimming, clamping or finite checks", () => {
    for (const [prefs, expected] of [[{ lastLoginIp: 0, lastLoginAt: "bad" }, { lastLoginIp: "", lastLoginAt: 0 }], [{ lastLoginIp: true, lastLoginAt: "Infinity" }, { lastLoginIp: "true", lastLoginAt: Infinity }], [{ lastLoginIp: " padded ", lastLoginAt: -5 }, { lastLoginIp: " padded ", lastLoginAt: -5 }]]) expect(lastLoginFieldsFromProfile({ preferences: prefs })).toEqual(expected);
    expect(lastLoginFieldsFromProfile({ preferences: Object.create({ lastLoginIp: "inherited", lastLoginAt: "7" }) })).toEqual({ lastLoginIp: "inherited", lastLoginAt: 7 });
  });
  it("retains exact IP prefix handling with no address validation or upper-case normalization", () => {
    for (const [input, expected] of [["::1", "127.0.0.1"], [" ::ffff:203.0.113.8 ", "203.0.113.8"], ["::FFFF:203.0.113.8", "::FFFF:203.0.113.8"], ["::ffff:bad", "bad"], ["::ffff:", ""], ["203.0.113.8, ignored", "203.0.113.8, ignored"], [0, ""], [true, "true"]]) expect(normalizeClientIp(input)).toBe(expected);
  });
  it("trims user IDs without changing case and forwards only normalized user and IP", async () => {
    expect(await recordUserLastLogin(" OWNER ", " ::ffff:203.0.113.8 ")).toBe(true); expect(h.persist).toHaveBeenCalledExactlyOnceWith("OWNER", "203.0.113.8");
  });
  it("skips empty IDs and IPs after converting both arguments in their original order", async () => {
    for (const [id, ip] of [[null, "ip"], [0, "ip"], [" ", "ip"], ["owner", false], ["owner", "::ffff:"]]) expect(await recordUserLastLogin(id, ip)).toBe(false); expect(h.persist).not.toHaveBeenCalled();
    const trace = [], reason = Error("IP conversion"); await expect(recordUserLastLogin({ toString() { trace.push("id"); return " "; } }, { toString() { trace.push("ip"); throw reason; } })).rejects.toBe(reason); expect(trace).toEqual(["id", "ip"]);
  });
  it("preserves persistence results without adding Boolean conversion", async () => {
    for (const value of [true, false, undefined, { raw: true }]) { h.persist.mockResolvedValueOnce(value); expect(await recordUserLastLogin("owner", "ip")).toBe(value); }
  });
  it("waits for database persistence and propagates rejection without reporting success", async () => {
    let release; h.persist.mockReturnValueOnce(new Promise(resolve => { release = resolve; })); let settled = false; const pending = recordUserLastLogin("owner", "ip").then(value => { settled = true; return value; }); await Promise.resolve(); expect(settled).toBe(false); release(false); expect(await pending).toBe(false);
    const reason = Error("database"); h.persist.mockRejectedValueOnce(reason); await expect(recordUserLastLogin("owner", "ip")).rejects.toBe(reason);
  });
  it("keeps imported persistence invocation unbound and leaves preference objects unchanged", async () => {
    h.persist.mockImplementation(function () { expect(this).toBeUndefined(); return true; }); const prefs = { lastLoginIp: "ip", lastLoginAt: 7, nested: {} }; expect(lastLoginFieldsFromProfile({ preferences: prefs })).toEqual({ lastLoginIp: "ip", lastLoginAt: 7 }); await recordUserLastLogin("owner", "ip"); expect(Object.keys(prefs)).toEqual(["lastLoginIp", "lastLoginAt", "nested"]);
  });
  it("retains mutable shared system-field exclusions and their insertion order", () => {
    expect([...PROFILE_META_PREFERENCE_KEYS]).toEqual(["lastLoginIp", "lastLoginAt", "lastActiveAt"]); const probe = "__metadata_contract_probe__"; try { PROFILE_META_PREFERENCE_KEYS.add(probe); expect(PROFILE_META_PREFERENCE_KEYS.has(probe)).toBe(true); } finally { PROFILE_META_PREFERENCE_KEYS.delete(probe); }
  });
  it("preserves getter, Symbol Number and coercion exceptions at their original boundaries", async () => {
    const reason = Error("getter"); expect(() => readPreferences({ get preferences() { throw reason; } })).toThrow(reason); expect(() => lastLoginFieldsFromProfile({ preferences: { lastLoginAt: Symbol("time") } })).toThrow(TypeError);
    expect(() => normalizeClientIp({ toString() { throw reason; } })).toThrow(reason); await expect(recordUserLastLogin({ toString() { throw reason; } }, "ip")).rejects.toBe(reason); expect(h.persist).not.toHaveBeenCalled();
  });
});
