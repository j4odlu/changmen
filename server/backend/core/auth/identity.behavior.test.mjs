import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authenticateIdentity } from "./identity.ts";

beforeEach(() => vi.stubEnv("AUTH_MODE", "dual"));
afterEach(() => vi.unstubAllEnvs());
const session = () => ({ id: "browser", userId: "owner", jwtSessionId: "epoch" });
const dependencies = (overrides = {}) => ({ authResolveBrowserSession: vi.fn(async () => session()), authGetUserStatus: vi.fn(async () => ({ userId: "owner", loginEpoch: "epoch" })), ...overrides });

describe("unified identity behavior", () => {
  it("preserves default inputs and does not normalize truthy untyped credentials", async () => {
    const deps = dependencies();
    expect(await authenticateIdentity({}, deps)).toEqual({ code: "AUTH_REQUIRED", userId: undefined });
    expect(deps.authGetUserStatus).not.toHaveBeenCalled();
    expect(deps.authResolveBrowserSession).not.toHaveBeenCalled();
    const token = { marker: true };
    expect((await authenticateIdentity({ token }, deps)).credentialType).toBe("token");
    expect(deps.authGetUserStatus).toHaveBeenCalledWith(token, { fresh: false });
  });

  it("preserves dependency receivers, audit/session references and lookup order", async () => {
    const trace = [], cookie = session(), audit = { nested: {} }, deps = {
      async authResolveBrowserSession(token, details) { expect(this).toBe(deps); expect(token).toBe("cookie"); expect(details).toBe(audit); trace.push("cookie"); return cookie; },
      async authGetUserStatus(token, options) { expect(this).toBe(deps); expect(token).toBe("jwt"); expect(options).toEqual({ fresh: true }); trace.push("jwt"); return { userId: "owner", loginEpoch: "epoch" }; },
      async authorizeClientCertificate(details, userId) { expect(this).toBe(deps); expect(details).toBe(audit); expect(userId).toBe("owner"); trace.push("certificate"); return null; },
    };
    const result = await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie", protocol: "cookie", audit, fresh: true }, deps);
    expect(result.session).toBe(cookie); expect(result).toEqual({ userId: "owner", sessionId: "browser", loginEpoch: "epoch", credentialType: "cookie", session: cookie });
    expect(trace).toEqual(["cookie", "jwt", "certificate"]);
  });

  it("awaits Cookie lookup before JWT lookup and certificate validation", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }), trace = [], deps = dependencies({ authResolveBrowserSession: async () => { trace.push("cookie-start"); await held; trace.push("cookie-end"); return session(); }, authGetUserStatus: async () => { trace.push("jwt"); return { userId: "owner", loginEpoch: "epoch" }; } });
    const pending = authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps);
    try { expect(trace).toEqual(["cookie-start"]); }
    finally { release(); }
    expect((await pending).credentialType).toBe("token"); expect(trace).toEqual(["cookie-start", "cookie-end", "jwt"]);
  });

  it("keeps temporary outage precedence before subsequent checks", async () => {
    const certificate = vi.fn(), deps = dependencies({ authorizeClientCertificate: certificate });
    deps.authResolveBrowserSession.mockResolvedValue({ temporary: true });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps)).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
    expect(deps.authGetUserStatus).not.toHaveBeenCalled(); expect(certificate).not.toHaveBeenCalled();
    deps.authResolveBrowserSession.mockResolvedValue(session()); deps.authGetUserStatus.mockResolvedValue({ code: "TEMPORARY_UNAVAILABLE" });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps)).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
    expect(certificate).not.toHaveBeenCalled();
  });

  it("preserves certificate denial before credential conflict classification", async () => {
    const deps = dependencies({ authorizeClientCertificate: vi.fn(async () => "CERT_BIND_FAILED") });
    deps.authGetUserStatus.mockResolvedValue({ userId: "other", loginEpoch: "other" });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps)).toEqual({ code: "CERT_BIND_FAILED" });
    expect(deps.authorizeClientCertificate).toHaveBeenCalledWith(undefined, "owner");
  });

  it("preserves strict user/epoch comparisons without coercion", async () => {
    for (const [cookie, jwt] of [[{ ...session(), userId: 7 }, { userId: "7", loginEpoch: "epoch" }], [{ ...session(), jwtSessionId: 7 }, { userId: "owner", loginEpoch: "7" }]]) {
      const deps = dependencies(); deps.authResolveBrowserSession.mockResolvedValue(cookie); deps.authGetUserStatus.mockResolvedValue(jwt);
      expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps)).toEqual({ code: "CREDENTIAL_CONFLICT" });
    }
  });

  it("keeps explicit-Cookie and legacy-token fallback branches distinct", async () => {
    const deps = dependencies(); deps.authGetUserStatus.mockResolvedValue({ code: "ACCESS_TOKEN_EXPIRED", userId: "owner" });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie" }, deps)).toEqual({ code: "ACCESS_TOKEN_EXPIRED", userId: "owner" });
    expect((await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie", protocol: "cookie" }, deps)).credentialType).toBe("cookie");
    deps.authResolveBrowserSession.mockResolvedValue({ revoked: true });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie", protocol: "cookie" }, deps)).toEqual({ code: "SESSION_REVOKED" });
  });

  it("rejects Cookie-only legacy tokens before identity lookups and overrides audit classification", async () => {
    vi.stubEnv("AUTH_MODE", "cookie"); const nested = {}, audit = { eventType: "wrong", result: "wrong", reasonCode: "wrong", nested }, deps = dependencies({ recordAuthAudit: vi.fn() });
    expect(await authenticateIdentity({ token: "jwt", browserSessionToken: "cookie", audit }, deps)).toEqual({ code: "JWT_DISABLED" });
    expect(deps.authResolveBrowserSession).not.toHaveBeenCalled(); expect(deps.authGetUserStatus).not.toHaveBeenCalled();
    const recorded = deps.recordAuthAudit.mock.calls[0][0]; expect(recorded).toEqual({ eventType: "AUTH_MIGRATION", result: "DENIED", reasonCode: "JWT_DISABLED", nested });
    expect(recorded).not.toBe(audit); expect(recorded.nested).toBe(nested); expect(deps.recordAuthAudit.mock.contexts).toEqual([deps]);
  });

  it("does not await best-effort audit and ignores sync/async audit failures", async () => {
    vi.stubEnv("AUTH_MODE", "cookie");
    for (const recordAuthAudit of [() => { throw new Error("audit"); }, () => Promise.reject(new Error("audit")), () => ({ get then() { throw new Error("audit then"); } }), () => new Promise(() => {})]) {
      expect(await authenticateIdentity({ token: "jwt" }, dependencies({ recordAuthAudit }))).toEqual({ code: "JWT_DISABLED" });
    }
    await new Promise(resolve => setImmediate(resolve));
  });

  it("classifies malformed input, dependency getters and rejected validation as unavailable", async () => {
    for (const input of [undefined, null, { get token() { throw new Error("input"); } }]) expect(await authenticateIdentity(input, dependencies())).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
    expect(await authenticateIdentity({ token: "jwt" }, { get authGetUserStatus() { throw new Error("getter"); } })).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
    expect(await authenticateIdentity({ token: "jwt" }, dependencies({ authorizeClientCertificate: () => Promise.reject(new Error("certificate")) }))).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
  });

  it("retains incomplete dependency result shapes without inventing successful identity fields", async () => {
    const deps = dependencies(); deps.authGetUserStatus.mockResolvedValue({});
    expect(await authenticateIdentity({ token: "jwt" }, deps)).toEqual({ userId: undefined, sessionId: undefined, loginEpoch: undefined, credentialType: "token" });
    const cookie = { userId: "owner" }; deps.authResolveBrowserSession.mockResolvedValue(cookie);
    expect(await authenticateIdentity({ browserSessionToken: "cookie" }, deps)).toEqual({ userId: "owner", sessionId: undefined, loginEpoch: undefined, credentialType: "cookie", session: cookie });
  });

  it("forwards the raw fresh flag and adopts dependency thenables", async () => {
    const deps = dependencies({ authGetUserStatus: vi.fn(() => ({ then(resolve) { resolve({ userId: "owner", loginEpoch: "epoch" }); } })) });
    expect((await authenticateIdentity({ token: "jwt", fresh: "raw" }, deps)).credentialType).toBe("token");
    expect(deps.authGetUserStatus).toHaveBeenCalledWith("jwt", { fresh: "raw" });
  });
});
