import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ resolve: vi.fn(), signOut: vi.fn(), profile: vi.fn(), json: vi.fn(), read: vi.fn(), cert: vi.fn(), certAudit: vi.fn(), enabled: vi.fn(), cookie: vi.fn(), setCookie: vi.fn(), cookieOnly: vi.fn(), audit: vi.fn(), csrf: vi.fn(), origin: vi.fn(), validCsrf: vi.fn(), webEnabled: vi.fn(), pm: vi.fn() }));
vi.mock("@changmen/db", () => ({ authResolveBrowserSession: h.resolve, authSignOutBrowserSession: h.signOut }));
vi.mock("../db/store.js", () => ({ loadProfileById: h.profile }));
vi.mock("../http/body.ts", () => ({ jsonResponse: h.json, readJsonBody: h.read }));
vi.mock("../shared/client_cert_gate.js", () => ({ readClientCertStatus: h.cert, clientCertCnFromSubject: vi.fn(), clientCertificateAudit: h.certAudit }));
vi.mock("./browser_session.js", () => ({ browserSessionEnabled: h.enabled, readBrowserSessionCookie: h.cookie, setBrowserSessionCookie: h.setCookie }));
vi.mock("@changmen/storage/auth_mode", () => ({ cookieOnlyAuth: h.cookieOnly }));
vi.mock("./web_session_security.js", () => ({ browserAuthAudit: h.audit, sessionCsrf: h.csrf, validAuthOrigin: h.origin, validSessionCsrf: h.validCsrf, webCookieEnabled: h.webEnabled }));
vi.mock("./pm_wallet_identity.js", () => ({ tryPmWalletIdentity: h.pm }));
import { tryWebSessionRoutes } from "./web_session_routes.js";
let session, profile, login, res, body, audit;
const req = (url = "/auth/session", method = "GET") => ({ url, method, headers: { "x-changmen-auth": "cookie", "content-type": "application/json" } });
beforeEach(() => {
  vi.resetAllMocks(); session = { id: "browser", userId: "u", jwtSessionId: "epoch", absoluteExpiresAt: 50_000, idleExpiresAt: 30_000 }; profile = { id: "u", userName: "owner", role: "leader", secret: "not-returned" }; body = { expectedBrowserSessionId: "browser", expectedLoginEpoch: "epoch" }; audit = { clientIp: "ip", userAgent: "agent" };
  h.resolve.mockResolvedValue(session); h.signOut.mockResolvedValue({ ok: true }); h.profile.mockResolvedValue(profile); h.read.mockImplementation(async () => body); h.cert.mockReturnValue({ hasClientCert: true, subject: "CN=owner" }); h.certAudit.mockReturnValue({ certCn: "owner" }); h.enabled.mockReturnValue(true); h.cookie.mockReturnValue("opaque"); h.cookieOnly.mockReturnValue(false); h.audit.mockReturnValue(audit); h.csrf.mockReturnValue("csrf"); h.origin.mockReturnValue(true); h.validCsrf.mockReturnValue(true); h.webEnabled.mockReturnValue(true); h.pm.mockResolvedValue(false);
  login = vi.fn().mockResolvedValue({ success: 1, info: { token: "jwt", refreshToken: "refresh", ID: "u" } }); res = { setHeader: vi.fn() };
});
const expectError = (status, code) => expect(h.json).toHaveBeenLastCalledWith(res, status, { code });

describe("browser session route behavior", () => {
  it("retains path matching and delegates PM before cache, method or session work", async () => {
    for (const url of [undefined, "/AUTH/session", "/auth", "/other/auth/session"]) expect(await tryWebSessionRoutes({ ...req(), url }, res)).toBe(false);
    h.json.mockClear(); res.setHeader.mockClear(); h.resolve.mockClear(); h.pm.mockClear();
    expect(await tryWebSessionRoutes({ headers: {} }, res)).toBe(false); expect(h.pm).not.toHaveBeenCalled();
    h.pm.mockResolvedValue(true); const request = req("/auth/pm-wallet-identity?query=1", "POST"); expect(await tryWebSessionRoutes(request, res)).toBe(true); expect(h.pm).toHaveBeenCalledWith(request, res); expect(res.setHeader).not.toHaveBeenCalled(); expect(h.resolve).not.toHaveBeenCalled();
  });
  it("writes no-store before handled errors and checks method before login flags", async () => {
    await tryWebSessionRoutes(req("/auth/unknown"), res); expectError(404, "NOT_FOUND"); expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    await tryWebSessionRoutes(req("/auth/login", "GET"), res); expectError(405, "METHOD_NOT_ALLOWED"); expect(h.webEnabled).not.toHaveBeenCalled(); expect(h.read).not.toHaveBeenCalled();
    for (const [path, method] of [["/auth/session", "POST"], ["/auth/logout", "GET"], ["/auth/session/renew", "GET"]]) { await tryWebSessionRoutes(req(path, method), res); expectError(405, "METHOD_NOT_ALLOWED"); } expect(h.resolve).not.toHaveBeenCalled();
  });
  it("preserves login flag short circuit and exact protocol/content-type/origin checks", async () => {
    h.webEnabled.mockReturnValue(false); await tryWebSessionRoutes(req("/auth/login", "POST"), res); expectError(503, "COOKIE_LOGIN_DISABLED"); expect(h.enabled).not.toHaveBeenCalled();
    h.webEnabled.mockReturnValue(true); h.enabled.mockReturnValue(false); await tryWebSessionRoutes(req("/auth/login", "POST"), res); expectError(503, "COOKIE_LOGIN_DISABLED"); expect(h.origin).not.toHaveBeenCalled();
    h.enabled.mockReturnValue(true);
    for (const headers of [{ "x-changmen-auth": "Cookie", "content-type": "application/json" }, { "x-changmen-auth": "cookie", "content-type": "Application/JSON" }]) { const request = req("/auth/login", "POST"); request.headers = headers; await tryWebSessionRoutes(request, res); expectError(403, "ORIGIN_INVALID"); }
    h.origin.mockReturnValue(false); await tryWebSessionRoutes(req("/auth/login", "POST"), res); expectError(403, "ORIGIN_INVALID"); expect(h.read).not.toHaveBeenCalled();
  });
  it("catches body reader failures before login while preserving raw body and argument references", async () => {
    h.read.mockRejectedValueOnce(Error("invalid")); await tryWebSessionRoutes(req("/auth/login", "POST"), res, { login }); expectError(400, "INVALID_BODY"); expect(login).not.toHaveBeenCalled();
    body = ["raw-json-array"]; const request = req("/auth/login", "POST"); request.headers["content-type"] = "application/json;charset=utf-8";
    await tryWebSessionRoutes(request, res, { login }); expect(login).toHaveBeenCalledWith(body, "ip", h.cert.mock.results[0].value, "agent", res); expect(login.mock.calls[0][0]).toBe(body);
  });
  it("strips token fields by mutating the returned success envelope only", async () => {
    const nested = {}, info = { token: "jwt", refreshToken: "refresh", ID: "u", nested }, result = { success: 1, msg: "ok", info }; login.mockResolvedValue(result);
    await tryWebSessionRoutes(req("/auth/login", "POST"), res, { login }); expect(h.json).toHaveBeenCalledWith(res, 200, result); expect(h.json.mock.calls[0][2]).toBe(result); expect(result.info).toEqual({ ID: "u", nested }); expect(result.info).not.toBe(info); expect(result.info.nested).toBe(nested); expect(info.token).toBe("jwt");
  });
  it("retains exact success comparison and unavailable login status mapping", async () => {
    for (const [result, status] of [[{ success: 0, code: "TEMPORARY_UNAVAILABLE", info: null }, 503], [{ success: 0, code: "LOGIN_RESULT_UNCERTAIN", info: null }, 503], [{ success: 0, code: "INVALID_CREDENTIALS", info: null }, 401], [{ success: "1", info: { token: "untouched" } }, 401], [{ success: 0, info: null }, 401]]) {
      login.mockResolvedValue(result); await tryWebSessionRoutes(req("/auth/login", "POST"), res, { login }); expect(h.json).toHaveBeenLastCalledWith(res, status, result);
    }
  });
  it("keeps missing callback, login failure and success-info errors outside body parsing catch", async () => {
    await expect(tryWebSessionRoutes(req("/auth/login", "POST"), res)).rejects.toBeInstanceOf(TypeError);
    const reason = Error("login failure"); login.mockRejectedValueOnce(reason); await expect(tryWebSessionRoutes(req("/auth/login", "POST"), res, { login })).rejects.toBe(reason);
    login.mockResolvedValue({ success: 1, info: null }); await expect(tryWebSessionRoutes(req("/auth/login", "POST"), res, { login })).rejects.toBeInstanceOf(TypeError);
    expect(h.json).not.toHaveBeenCalled();
  });
  it("merges session audit in order and gives temporary state priority over revocation", async () => {
    const nested = {}; h.audit.mockReturnValue({ clientIp: "ip", userAgent: "agent", nested }); h.certAudit.mockReturnValue({ clientIp: "cert-ip", certCn: "owner" });
    h.resolve.mockResolvedValue({ temporary: true, invalid: true, revoked: true }); await tryWebSessionRoutes(req(), res); expectError(503, "TEMPORARY_UNAVAILABLE"); expect(h.resolve).toHaveBeenCalledWith("opaque", { clientIp: "cert-ip", userAgent: "agent", nested, certCn: "owner" }); expect(h.resolve.mock.calls[0][1].nested).toBe(nested);
    for (const state of [null, undefined, { invalid: true }, { revoked: true }]) { h.resolve.mockResolvedValue(state); await tryWebSessionRoutes(req(), res); expectError(401, "SESSION_REVOKED"); } expect(h.profile).not.toHaveBeenCalled(); expect(h.read).not.toHaveBeenCalled();
  });
  it("returns only public session fields, falls back to user role and leaves Cookie unwritten", async () => {
    profile.role = ""; h.cookieOnly.mockReturnValue(true); await tryWebSessionRoutes(req("/auth/session?query=1"), res);
    expect(h.json).toHaveBeenCalledWith(res, 200, { user: { id: "u", userName: "owner", role: "user" }, browserSessionId: "browser", loginEpoch: "epoch", absoluteExpiresAt: 50_000, idleExpiresAt: 30_000, cookieEnabled: true, csrfToken: "csrf", persistent: true });
    expect(h.profile).toHaveBeenCalledWith("u"); expect(h.setCookie).not.toHaveBeenCalled(); expect(h.validCsrf).not.toHaveBeenCalled(); expect(h.read).not.toHaveBeenCalled();
    h.profile.mockResolvedValue(null); await tryWebSessionRoutes(req(), res); expectError(503, "TEMPORARY_UNAVAILABLE");
  });
  it("checks mutation CSRF before body parsing and catches only reader rejection", async () => {
    h.validCsrf.mockReturnValue(false); await tryWebSessionRoutes(req("/auth/logout", "POST"), res); expectError(403, "CSRF_INVALID"); expect(h.read).not.toHaveBeenCalled();
    h.validCsrf.mockReturnValue(true); h.read.mockRejectedValueOnce(Error("body")); await tryWebSessionRoutes(req("/auth/logout", "POST"), res); expectError(400, "INVALID_BODY");
    body = null; await expect(tryWebSessionRoutes(req("/auth/logout", "POST"), res)).rejects.toBeInstanceOf(TypeError); expect(h.signOut).not.toHaveBeenCalled();
  });
  it("blocks stale renewal/logout expectations before Cookie or sign-out writes", async () => {
    for (const path of ["/auth/session/renew", "/auth/logout"]) for (const expectation of [{ expectedBrowserSessionId: "old", expectedLoginEpoch: "epoch" }, { expectedBrowserSessionId: "browser", expectedLoginEpoch: "old" }, {}]) { body = expectation; await tryWebSessionRoutes(req(path, "POST"), res); expectError(409, "SESSION_CONFLICT"); }
    expect(h.setCookie).not.toHaveBeenCalled(); expect(h.signOut).not.toHaveBeenCalled();
  });
  it("renews the same Cookie before replying and retains missing-identity comparison behavior", async () => {
    await tryWebSessionRoutes(req("/auth/session/renew", "POST"), res); expect(h.setCookie).toHaveBeenCalledWith(res, "opaque", 50_000); expect(h.json).toHaveBeenCalledWith(res, 200, { ok: true }); expect(h.setCookie.mock.invocationCallOrder[0]).toBeLessThan(h.json.mock.invocationCallOrder[0]); expect(h.signOut).not.toHaveBeenCalled();
    h.resolve.mockResolvedValue({}); body = {}; await tryWebSessionRoutes(req("/auth/session/renew", "POST"), res); expect(h.setCookie).toHaveBeenLastCalledWith(res, "opaque", undefined);
  });
  it("retains logout temporary/conflict precedence and never emits a Cookie write", async () => {
    for (const [result, status, code] of [[{ temporary: true, conflict: true }, 503, "TEMPORARY_UNAVAILABLE"], [{ conflict: true }, 409, "SESSION_CONFLICT"], [{ ok: true }, 200]]) {
      h.signOut.mockResolvedValue(result); await tryWebSessionRoutes(req("/auth/logout", "POST"), res); if (code) expectError(status, code); else expect(h.json).toHaveBeenLastCalledWith(res, status, { ok: true });
    }
    expect(h.signOut.mock.calls[0][0]).toBe(session); expect(h.setCookie).not.toHaveBeenCalled();
  });
  it("propagates delegation, session, profile and sign-out failures without clearing Cookie", async () => {
    const reason = Error("outage"); h.pm.mockRejectedValueOnce(reason); await expect(tryWebSessionRoutes(req(), res)).rejects.toBe(reason); expect(res.setHeader).not.toHaveBeenCalled();
    h.resolve.mockRejectedValueOnce(reason); await expect(tryWebSessionRoutes(req(), res)).rejects.toBe(reason);
    h.profile.mockRejectedValueOnce(reason); await expect(tryWebSessionRoutes(req(), res)).rejects.toBe(reason);
    h.signOut.mockRejectedValueOnce(reason); await expect(tryWebSessionRoutes(req("/auth/logout", "POST"), res)).rejects.toBe(reason); expect(h.setCookie).not.toHaveBeenCalled();
  });
});
