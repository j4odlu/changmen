import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let auth;
beforeEach(async () => { vi.stubEnv("AUTH_MODE", "dual"); vi.resetModules(); auth = await import("./request_auth.js"); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const input = { token: "jwt", browserSessionToken: "opaque", action: "Client_GetMatchs" };
const cookie = { id: "browser", userId: "owner", jwtSessionId: "epoch" };
const dependencies = overrides => ({ authGetUserStatus: vi.fn(async () => ({ userId: "owner", loginEpoch: "epoch" })), authBrowserSession: vi.fn(async () => ({ accessToken: "restored" })), getProfileById: vi.fn(() => ({ id: "owner" })), loadProfileById: vi.fn(async () => null), ...overrides });

describe("request authentication behavior", () => {
  it("preserves known/fallback messages, raw codes and existing inherited message keys", () => {
    expect(auth.authFailure("AUTH_REQUIRED")).toEqual({ success: 0, code: "AUTH_REQUIRED", msg: "未登录", info: null });
    const code = { toString: () => "unknown" }, first = auth.authFailure(code), second = auth.authFailure(code);
    expect(first).toEqual({ success: 0, code, msg: "未登录", info: null }); expect(first.code).toBe(code); expect(first).not.toBe(second);
    expect(auth.authFailure("toString").msg).toBe(Object.prototype.toString);
    expect(auth.authFailure("constructor").msg).toBe(Object);
  });

  it("rejects retired Cookie-only actions before inspecting dependencies", async () => {
    vi.stubEnv("AUTH_MODE", "cookie"); const poison = new Proxy({}, { get() { throw new Error("must not inspect"); } });
    for (const action of ["Client_Login", "Client_RefreshToken", "Client_Logout"]) expect(await auth.resolveRequestAuth({ ...input, action }, poison)).toEqual({ token: "", user: null, failure: auth.authFailure("COOKIE_LOGIN_REQUIRED") });
  });

  it("lets dual-mode refresh classify credentials without inspecting dependencies", async () => {
    const token = {}, poison = new Proxy({}, { get() { throw new Error("must not inspect"); } });
    expect(await auth.resolveRequestAuth({ token, action: "Client_RefreshToken" }, poison)).toEqual({ token, user: null });
  });

  it("preserves method receivers, cache references and branch-specific lookup arguments", async () => {
    for (const direct of [false, true]) {
      const profile = { id: "owner" }, trace = [], deps = {
        authGetUserStatus(token, ...options) { expect(this).toBe(deps); trace.push(["token", token, options]); return { userId: "owner", loginEpoch: "epoch" }; },
        getProfileById(id) { expect(this).toBe(deps); trace.push(["cache", id]); return profile; },
        loadProfileById() { throw new Error("must not load"); },
      };
      if (direct) deps.authResolveBrowserSession = function () { expect(this).toBe(deps); trace.push(["cookie"]); return cookie; };
      const result = await auth.resolveRequestAuth(input, deps);
      expect(result.user).toBe(profile); expect(result.token).toBe("jwt");
      expect(trace).toEqual(direct ? [["cookie"], ["token", "jwt", [{ fresh: false }]], ["cache", "owner"]] : [["token", "jwt", []], ["cache", "owner"]]);
    }
  });

  it("awaits profile fallback after the cache miss and preserves the original profile object", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }), profile = { id: "owner" }, trace = [];
    const deps = dependencies({ getProfileById: () => { trace.push("cache"); return null; }, loadProfileById: async () => { trace.push("load"); await held; trace.push("loaded"); return profile; } });
    const pending = auth.resolveRequestAuth(input, deps);
    try { await new Promise(resolve => setImmediate(resolve)); expect(trace).toEqual(["cache", "load"]); }
    finally { release(); }
    expect((await pending).user).toBe(profile); expect(trace).toEqual(["cache", "load", "loaded"]);
  });

  it("does not await a truthy cached thenable before returning it in the result", async () => {
    const then = vi.fn(), cached = { then }, deps = dependencies({ getProfileById: () => cached });
    expect((await auth.resolveRequestAuth(input, deps)).user).toBe(cached);
    expect(then).not.toHaveBeenCalled(); expect(deps.loadProfileById).not.toHaveBeenCalled();
  });

  it("keeps missing-profile result shapes distinct between direct and legacy branches", async () => {
    for (const direct of [false, true]) {
      const deps = dependencies({ getProfileById: () => null, loadProfileById: async () => null });
      if (direct) deps.authResolveBrowserSession = async () => cookie;
      const result = await auth.resolveRequestAuth(input, deps);
      expect(result.failure.code).toBe("TEMPORARY_UNAVAILABLE"); expect(result.user).toBeNull();
      expect(Object.hasOwn(result, "userId")).toBe(!direct); if (!direct) expect(result.userId).toBe("owner");
    }
  });

  it("propagates cache and profile-load failures instead of adding a new catch boundary", async () => {
    const reason = new Error("profile failure");
    for (const direct of [false, true]) for (const cacheThrows of [false, true]) {
      const deps = dependencies({ getProfileById: () => { if (cacheThrows) throw reason; return null; }, loadProfileById: () => Promise.reject(reason) });
      if (direct) deps.authResolveBrowserSession = async () => cookie;
      await expect(auth.resolveRequestAuth(input, deps)).rejects.toBe(reason);
    }
  });

  it("preserves legacy Cookie restoration precedence and effective token propagation", async () => {
    for (const [restored, code] of [[{ temporary: true, revoked: true }, "TEMPORARY_UNAVAILABLE"], [{ revoked: true }, "SESSION_REVOKED"], [null, "REFRESH_TOKEN_EXPIRED"], [{}, "REFRESH_TOKEN_EXPIRED"]]) {
      const deps = dependencies({ authBrowserSession: async () => restored });
      expect((await auth.resolveRequestAuth({ ...input, token: "" }, deps)).failure.code).toBe(code); expect(deps.authGetUserStatus).not.toHaveBeenCalled();
    }
    const audit = {}, deps = dependencies(); const result = await auth.resolveRequestAuth({ ...input, token: "", audit }, deps);
    expect(deps.authBrowserSession).toHaveBeenCalledWith("opaque", audit); expect(deps.authGetUserStatus).toHaveBeenCalledWith("restored"); expect(result.token).toBe("restored");
  });

  it("preserves the legacy dependency rejection boundary and direct identity classification", async () => {
    const reason = new Error("token lookup"), legacy = dependencies({ authGetUserStatus: () => Promise.reject(reason) });
    await expect(auth.resolveRequestAuth(input, legacy)).rejects.toBe(reason);
    const direct = { ...legacy, authResolveBrowserSession: async () => cookie };
    expect((await auth.resolveRequestAuth(input, direct)).failure.code).toBe("TEMPORARY_UNAVAILABLE");
    await expect(auth.resolveRequestAuth(input, dependencies({ authGetUserStatus: async () => null }))).rejects.toBeInstanceOf(TypeError);
  });

  it("preserves audit suppression at zero, exact expiry and backward timestamps", () => {
    expect(auth.shouldAuditAccessFailure("owner", "code", 0)).toBe(true);
    expect(auth.shouldAuditAccessFailure("owner", "code", 59_999)).toBe(false);
    expect(auth.shouldAuditAccessFailure("owner", "code", -1)).toBe(false);
    expect(auth.shouldAuditAccessFailure("owner", "code", 60_000)).toBe(true);
    expect(auth.shouldAuditAccessFailure("owner", "other", 60_001)).toBe(true);
  });

  it("keeps template key aliases and propagates key coercion failures", () => {
    expect(auth.shouldAuditAccessFailure({ toString: () => "owner" }, "code", 1)).toBe(true);
    expect(auth.shouldAuditAccessFailure("owner", { toString: () => "code" }, 2)).toBe(false);
    expect(auth.shouldAuditAccessFailure("a:b", "c", 1)).toBe(true);
    expect(auth.shouldAuditAccessFailure("a", "b:c", 2)).toBe(false);
    for (const userId of [undefined, null, false, 0, ""]) expect(auth.shouldAuditAccessFailure(userId, Symbol("unused"), 1)).toBe(false);
    expect(() => auth.shouldAuditAccessFailure("owner", Symbol("code"), 1)).toThrow(TypeError);
  });

  it("clears audit capacity only after the duplicate suppression check", () => {
    for (let i = 0; i < 1_000; i++) expect(auth.shouldAuditAccessFailure(`owner-${i}`, "code", 0)).toBe(true);
    expect(auth.shouldAuditAccessFailure("owner-0", "code", 1)).toBe(false);
    expect(auth.shouldAuditAccessFailure("fresh", "code", 1)).toBe(true);
    expect(auth.shouldAuditAccessFailure("owner-0", "code", 2)).toBe(true);
  });

  it("reads the default audit timestamp only when omitted", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000);
    expect(auth.shouldAuditAccessFailure("owner", "code")).toBe(true);
    expect(clock).toHaveBeenCalledTimes(1); expect(auth.shouldAuditAccessFailure("owner", "code", 1_001)).toBe(false); expect(clock).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(61_000); expect(auth.shouldAuditAccessFailure("owner", "code")).toBe(true);
  });
});
