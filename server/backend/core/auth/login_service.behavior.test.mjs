import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ rate: vi.fn(), failure: vi.fn(), success: vi.fn(), enabled: vi.fn(), setCookie: vi.fn(), bind: vi.fn(), cn: vi.fn() }));
vi.mock("./login_rate_limit.ts", () => ({ checkLoginRateLimit: h.rate, recordLoginFailure: h.failure, recordLoginSuccess: h.success }));
vi.mock("./browser_session.js", () => ({ browserSessionEnabled: h.enabled, setBrowserSessionCookie: h.setCookie }));
vi.mock("../shared/client_cert_gate.js", () => ({ certLoginBindError: h.bind, clientCertCnFromSubject: h.cn }));
import { login } from "./login_service.js";
let deps, profile, auth, body, response, cert;
beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("AUTH_MODE", "dual"); vi.spyOn(Date, "now").mockReturnValue(10_000);
  profile = { id: "owner", userName: "river" }; auth = { userId: "owner", email: "river@example.test", accessToken: "jwt", browserAccessToken: "browser-jwt", refreshToken: "refresh", browserSession: { token: "opaque", absoluteExpiresAt: 50_000 } }; body = { userName: "river", password: "fixture-password" }; response = { setHeader: vi.fn() }; cert = { hasClientCert: true, subject: "CN=river", fingerprint: "fingerprint" };
  h.rate.mockReturnValue({ limited: false, retryAfterSec: 0 }); h.enabled.mockReturnValue(true); h.bind.mockReturnValue(null); h.cn.mockReturnValue("river");
  deps = { db: { isAuthConfigured: vi.fn(() => true), recordAuthAudit: vi.fn(), certificateRegistryEnabled: vi.fn(() => false), getClientCertificate: vi.fn(), authorizeClientCertificate: vi.fn(async () => null), authSignIn: vi.fn(async (_name, _password, _audit, options) => { await options.validateProfile(profile); return auth; }), insertProfile: vi.fn(async () => true) }, loadProfileById: vi.fn(async () => profile), assertProfileActive: vi.fn(), touchUserPresence: vi.fn(), recordUserLastLogin: vi.fn() };
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("login use case transaction and policy behavior", () => {
  it("rejects Cookie-only calls without a response before body or dependencies are read", async () => {
    vi.stubEnv("AUTH_MODE", "cookie"); expect(await login(null, null)).toMatchObject({ code: "COOKIE_LOGIN_REQUIRED" }); expect(h.rate).not.toHaveBeenCalled();
  });
  it("retains username alias priority and validation before rate/database checks", async () => {
    expect((await login({ userName: "", username: "river", password: body.password }, deps)).success).toBe(1); expect(deps.db.authSignIn.mock.calls[0][0]).toBe("river");
    h.rate.mockClear(); deps.db.isAuthConfigured.mockClear(); expect(await login({ userName: " ", username: "river", password: "" }, deps)).toEqual({ success: 0, msg: "用户名或密码不能为空", info: null }); expect(h.rate).not.toHaveBeenCalled(); expect(deps.db.isAuthConfigured).not.toHaveBeenCalled();
  });
  it("audits rate rejection without awaiting the audit and leaves failures unrecorded", async () => {
    h.rate.mockReturnValue({ limited: true, retryAfterSec: 7 }); deps.db.recordAuthAudit.mockReturnValue(new Promise(() => {}));
    expect(await login(body, deps, "ip", cert, "agent")).toMatchObject({ code: "RATE_LIMITED", msg: "登录尝试过于频繁，请在 7 秒后重试" }); expect(deps.db.recordAuthAudit).toHaveBeenCalledWith({ userName: "river", clientIp: "ip", userAgent: "agent", eventType: "LOGIN", result: "DENIED", reasonCode: "RATE_LIMITED" }); expect(deps.db.isAuthConfigured).not.toHaveBeenCalled(); expect(h.failure).not.toHaveBeenCalled();
  });
  it("checks auth configuration before certificates or password verification", async () => {
    deps.db.isAuthConfigured.mockReturnValue(false); expect((await login(body, deps, "", cert)).code).toBe("TEMPORARY_UNAVAILABLE"); expect(h.cn).not.toHaveBeenCalled(); expect(deps.db.getClientCertificate).not.toHaveBeenCalled(); expect(deps.db.authSignIn).not.toHaveBeenCalled();
  });
  it("maps certificate registry lookup failure before password verification", async () => {
    deps.db.certificateRegistryEnabled.mockReturnValue(true); deps.db.getClientCertificate.mockRejectedValue(Error("registry")); expect((await login(body, deps, "", cert)).msg).toBe("证书登记服务暂时不可用"); expect(deps.db.authSignIn).not.toHaveBeenCalled(); expect(h.failure).not.toHaveBeenCalled();
  });
  it("retains registered-certificate expiry/revocation precedence and exact boundary", async () => {
    deps.db.certificateRegistryEnabled.mockReturnValue(true);
    for (const binding of [{ expires_at: 10_000 }, { expires_at: 50_000, revoked_at: 1 }]) { deps.db.getClientCertificate.mockResolvedValue(binding); expect((await login(body, deps, "ip", cert, "agent")).msg).toBe("客户端证书已吊销或过期"); }
    expect(deps.db.authSignIn).not.toHaveBeenCalled(); expect(h.failure).toHaveBeenCalledTimes(2); expect(deps.db.recordAuthAudit).toHaveBeenCalledWith(expect.objectContaining({ reasonCode: "CERT_BIND_FAILED", certFingerprint: "fingerprint" }));
    deps.db.getClientCertificate.mockResolvedValue({ expires_at: "not-a-number" }); expect((await login(body, deps, "", cert)).success).toBe(1);
  });
  it("keeps legacy certificate checks before and inside transaction and after profile hydration", async () => {
    await login(body, deps, "ip", cert, "agent", response); expect(h.bind.mock.calls.map(args => args[0])).toEqual(["river", "river", "river"]); expect(h.bind.mock.calls.every(args => args[1] === cert)).toBe(true);
    expect(deps.db.authSignIn.mock.calls[0][2]).toEqual({ clientIp: "ip", certCn: "river", certFingerprint: "fingerprint", userAgent: "agent" });
    expect(deps.assertProfileActive).toHaveBeenCalledTimes(2); expect(deps.assertProfileActive.mock.invocationCallOrder[0]).toBeLessThan(h.setCookie.mock.invocationCallOrder[0]);
  });
  it("awaits in-transaction profile validation before exposing Cookie or loading profile", async () => {
    let release; deps.assertProfileActive.mockReturnValueOnce(new Promise(resolve => { release = resolve; })); let settled = false;
    const pending = login(body, deps, "", cert, "", response).then(result => { settled = true; return result; }); await Promise.resolve(); await Promise.resolve(); expect(settled).toBe(false); expect(h.setCookie).not.toHaveBeenCalled(); expect(deps.loadProfileById).not.toHaveBeenCalled(); release(); expect((await pending).success).toBe(1);
  });
  it("retains certificate validator error code and transaction rejection without creating Cookie", async () => {
    deps.db.certificateRegistryEnabled.mockReturnValue(true); deps.db.getClientCertificate.mockResolvedValue({ expires_at: 50_000 }); deps.db.authorizeClientCertificate.mockResolvedValue("binding failure");
    await expect(login(body, deps, "", cert, "", response)).rejects.toMatchObject({ code: "CERT_BIND_FAILED", message: "binding failure" }); expect(deps.assertProfileActive).not.toHaveBeenCalled(); expect(h.setCookie).not.toHaveBeenCalled();
  });
  it("preserves transaction result failure classification including present undefined error keys", async () => {
    for (const [value, code] of [[{ error: "cert", message: "certificate" }, "CERT_BIND_FAILED"], [{ error: "db" }, "TEMPORARY_UNAVAILABLE"], [null, "INVALID_CREDENTIALS"], [{ error: undefined }, "INVALID_CREDENTIALS"], [Object.create({ error: "password" }), "INVALID_CREDENTIALS"]]) { deps.db.authSignIn.mockResolvedValue(value); expect((await login(body, deps, "", cert, "", response)).code).toBe(code); }
    expect(h.failure).toHaveBeenCalledTimes(3); expect(h.setCookie).not.toHaveBeenCalled(); expect(deps.loadProfileById).not.toHaveBeenCalled();
  });
  it("writes committed Cookie before profile hydration and preserves it on thrown profile load", async () => {
    const reason = Error("profile read"); deps.loadProfileById.mockImplementation(async () => { expect(h.setCookie).toHaveBeenCalledWith(response, "opaque", 50_000); throw reason; }); await expect(login(body, deps, "", cert, "", response)).rejects.toBe(reason); expect(h.setCookie).toHaveBeenCalledOnce(); expect(deps.touchUserPresence).not.toHaveBeenCalled();
  });
  it("keeps fallback profile insertion contents, order and explicit success requirement", async () => {
    deps.loadProfileById.mockResolvedValueOnce(null).mockResolvedValueOnce(profile); expect((await login(body, deps, "", cert, "", response)).success).toBe(1);
    expect(deps.db.insertProfile).toHaveBeenCalledWith("owner", { id: "owner", user_name: "river", accounts: [], betting_config: {}, collect_config: {}, preferences: {}, created_at: 10_000, updated_at: 10_000 }); expect(deps.loadProfileById).toHaveBeenCalledTimes(2);
    deps.loadProfileById.mockReset().mockResolvedValue(null); deps.db.insertProfile.mockResolvedValue(false); expect((await login(body, deps, "", cert, "", response)).code).toBe("LOGIN_RESULT_UNCERTAIN"); expect(deps.loadProfileById).toHaveBeenCalledOnce();
  });
  it("uses hydrated username for post-commit binding and returns failure without extra rate failure", async () => {
    deps.loadProfileById.mockResolvedValue({ ...profile, userName: " renamed " }); h.bind.mockReturnValueOnce(null).mockReturnValueOnce(null).mockReturnValueOnce("post binding"); expect((await login(body, deps, "", cert, "", response)).msg).toBe("post binding"); expect(h.bind).toHaveBeenLastCalledWith("renamed", cert); expect(h.failure).not.toHaveBeenCalled(); expect(deps.touchUserPresence).not.toHaveBeenCalled();
  });
  it("maps only post-commit active-profile errors and retains null error property failure", async () => {
    deps.assertProfileActive.mockResolvedValueOnce().mockRejectedValueOnce(Error("disabled")); expect((await login(body, deps, "", cert, "", response)).msg).toBe("disabled"); expect(h.setCookie).toHaveBeenCalledOnce(); expect(deps.touchUserPresence).not.toHaveBeenCalled();
    deps.assertProfileActive.mockReset().mockResolvedValueOnce().mockRejectedValueOnce(null); await expect(login(body, deps)).rejects.toBeInstanceOf(TypeError);
  });
  it("preserves presence, last-login and limiter-success order without awaiting presence", async () => {
    deps.touchUserPresence.mockReturnValue(new Promise(() => {})); let release; deps.recordUserLastLogin.mockReturnValue(new Promise(resolve => { release = resolve; })); let settled = false;
    const pending = login(body, deps, "ip", cert).then(result => { settled = true; return result; }); for (let i = 0; i < 8; i++) await Promise.resolve(); expect(settled).toBe(false); expect(deps.touchUserPresence).toHaveBeenCalledWith("owner"); expect(deps.recordUserLastLogin).toHaveBeenCalledWith("owner", "ip"); expect(h.success).not.toHaveBeenCalled(); release(); expect((await pending).success).toBe(1); expect(h.success).toHaveBeenCalledWith("river", "ip");
  });
  it("propagates last-login failure without limiter success and preserves mode-specific output keys", async () => {
    deps.recordUserLastLogin.mockRejectedValueOnce(Error("last-login")); await expect(login(body, deps)).rejects.toThrow("last-login"); expect(h.success).not.toHaveBeenCalled();
    vi.stubEnv("AUTH_MODE", "cookie"); const cookie = await login(body, deps, "", cert, "", response); expect(cookie.info).toEqual({ sessionMode: "cookie", userName: "river", ID: "owner" });
    vi.stubEnv("AUTH_MODE", "dual"); const legacy = await login(body, deps); expect(legacy.info).toEqual({ token: "jwt", refreshToken: "refresh", sessionMode: "legacy", userName: "river", ID: "owner" });
  });
});
