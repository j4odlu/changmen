import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ resolve: vi.fn(), csrf: vi.fn(), enabled: vi.fn(), cookie: vi.fn(), audit: vi.fn(), certAudit: vi.fn(), readCert: vi.fn(), cn: vi.fn(), get: vi.fn(), load: vi.fn(), db: { authResolveBrowserSession: vi.fn(), authGetUserStatus: vi.fn(), authorizeClientCertificate: vi.fn(), recordAuthAudit: vi.fn() } }));
vi.mock("@changmen/db", () => h.db);
vi.mock("../db/store.js", () => ({ getProfileById: h.get, loadProfileById: h.load }));
vi.mock("./request_auth.js", () => ({ resolveRequestAuth: h.resolve }));
vi.mock("./browser_session.js", () => ({ browserSessionEnabled: h.enabled, readBrowserSessionCookie: h.cookie }));
vi.mock("./web_session_security.js", () => ({ browserAuthAudit: h.audit, validSessionCsrf: h.csrf }));
vi.mock("../shared/client_cert_gate.js", () => ({ readClientCertStatus: h.readCert, clientCertCnFromSubject: h.cn, clientCertificateAudit: h.certAudit }));
import { requireHttpUser, readAccessToken } from "./http_identity.js";

let profile, identity;
beforeEach(() => { vi.resetAllMocks(); profile = { id: "owner" }; identity = { loginEpoch: "epoch" }; h.resolve.mockResolvedValue({ user: profile, identity }); h.enabled.mockReturnValue(true); h.cookie.mockReturnValue("opaque"); h.audit.mockReturnValue({ clientIp: "request-ip", userAgent: "agent" }); h.certAudit.mockReturnValue({ certCn: "owner", certFingerprint: "fingerprint" }); h.csrf.mockReturnValue(true); });
afterEach(() => vi.restoreAllMocks());
const request = (fields = {}) => ({ method: "GET", headers: { authorization: "Bearer jwt", "x-changmen-auth": "cookie" }, ...fields });
const unavailable = { error: { status: 503, body: { error: "登录服务暂时不可用", code: "TEMPORARY_UNAVAILABLE" } } };

describe("HTTP authentication adapter behavior", () => {
  it("preserves Bearer recognition and legacy header truthiness without extra normalization", () => {
    for (const [headers, expected] of [[{ authorization: "  bEaReR\t jwt value  " }, "jwt value"], [{ authorization: "Bearer", token: "legacy" }, "legacy"], [{ authorization: "Basic value", token: "lower", Token: "upper" }, "lower"], [{ token: 0, Token: "upper" }, "upper"], [{ authorization: ["Bearer one", "two"] }, "one,two"], [{ token: " " , Token: "upper" }, ""], [{}, ""]]) expect(readAccessToken({ headers })).toBe(expected);
  });

  it("keeps token getter order and catches credential conversion failures only inside the adapter", async () => {
    const trace = [], req = { headers: { get authorization() { trace.push("authorization"); return "Basic ignored"; }, get token() { trace.push("token"); return 0; }, get Token() { trace.push("Token"); return "upper"; } } };
    expect(readAccessToken(req)).toBe("upper"); expect(trace).toEqual(["authorization", "token", "Token"]);
    const reason = new Error("token conversion"), broken = { headers: { authorization: { toString() { throw reason; } } } };
    expect(() => readAccessToken(broken)).toThrow(reason); expect(await requireHttpUser(broken)).toEqual(unavailable); expect(h.resolve).not.toHaveBeenCalled();
  });

  it("preserves audit merge order, request references and dependency override identity", async () => {
    const nested = {}, req = request(), override = vi.fn(); h.audit.mockReturnValue({ clientIp: "request-ip", nested }); h.certAudit.mockReturnValue({ clientIp: "certificate-ip", certCn: "owner" });
    await requireHttpUser(req, {}, { authGetUserStatus: override, getProfileById: undefined });
    const [input, deps] = h.resolve.mock.calls[0];
    expect(input).toEqual({ token: "jwt", browserSessionToken: "opaque", protocol: "cookie", action: "Http", audit: { clientIp: "certificate-ip", nested, certCn: "owner" } }); expect(input.audit.nested).toBe(nested);
    expect(deps).toEqual({ ...h.db, getProfileById: undefined, loadProfileById: h.load, authGetUserStatus: override });
    expect(h.audit).toHaveBeenCalledWith(req); expect(h.certAudit).toHaveBeenCalledWith(req); expect(h.cookie).toHaveBeenCalledWith(req);
    expect(h.readCert).not.toHaveBeenCalled(); expect(h.cn).not.toHaveBeenCalled();
  });

  it("uses existing defaults and skips Cookie reading when browser sessions are disabled", async () => {
    h.enabled.mockReturnValue(false); expect((await requireHttpUser(request())).user).toBe(profile);
    expect(h.cookie).not.toHaveBeenCalled(); expect(h.resolve.mock.calls[0][0].browserSessionToken).toBe("");
    expect(h.resolve.mock.calls[0][1]).toEqual({ ...h.db, getProfileById: h.get, loadProfileById: h.load });
  });

  it("maps explicit failures to 503 or 401 before CSRF work and preserves messages", async () => {
    const session = {};
    for (const code of ["TEMPORARY_UNAVAILABLE", "SESSION_REVOKED", "CREDENTIAL_CONFLICT", undefined]) {
      const message = { raw: code }; h.resolve.mockResolvedValue({ failure: { code, msg: message }, session });
      expect(await requireHttpUser(request())).toEqual({ error: { status: code === "TEMPORARY_UNAVAILABLE" ? 503 : 401, body: { error: message, code } } });
    }
    expect(h.csrf).not.toHaveBeenCalled();
  });

  it("skips CSRF for exact GET/HEAD reads unless explicitly forced", async () => {
    const session = {}; h.resolve.mockResolvedValue({ user: profile, identity, session }); h.csrf.mockReturnValue(false);
    for (const method of ["GET", "HEAD"]) {
      expect((await requireHttpUser(request({ method }))).user).toBe(profile);
      expect((await requireHttpUser(request({ method }), { alwaysCsrf: true })).error.status).toBe(403);
    }
    expect(h.csrf).toHaveBeenCalledTimes(2);
  });

  it("preserves method case and missing-method behavior for Cookie writes", async () => {
    const session = {}; h.resolve.mockResolvedValue({ user: profile, identity, session }); h.csrf.mockReturnValue(false);
    for (const method of ["POST", "DELETE", "get", undefined, ""]) expect(await requireHttpUser(request({ method }))).toEqual({ error: { status: 403, body: { error: "请求校验失败", code: "CSRF_INVALID" } } });
    expect(h.csrf).toHaveBeenCalledTimes(5);
  });

  it("short-circuits method reads when no session exists or CSRF is forced", async () => {
    const req = request(); Object.defineProperty(req, "method", { get() { throw new Error("unused method"); } });
    expect((await requireHttpUser(req)).user).toBe(profile); expect(h.csrf).not.toHaveBeenCalled();
    h.resolve.mockResolvedValue({ user: profile, identity, session: {} });
    expect((await requireHttpUser(req, { alwaysCsrf: true })).user).toBe(profile); expect(h.csrf).toHaveBeenCalledTimes(1);
  });

  it("returns original user/identity references without manufacturing missing identity", async () => {
    const result = await requireHttpUser(request()); expect(result.user).toBe(profile); expect(result.identity).toBe(identity); expect(Object.keys(result)).toEqual(["user", "identity"]);
    h.resolve.mockResolvedValue({ user: null }); expect(await requireHttpUser(request())).toEqual({ user: null, identity: undefined });
  });

  it("maps resolver, audit and CSRF exceptions to the existing temporary-unavailable response", async () => {
    const reason = new Error("dependency failure"); h.resolve.mockRejectedValueOnce(reason); expect(await requireHttpUser(request())).toEqual(unavailable);
    h.resolve.mockResolvedValueOnce(null); expect(await requireHttpUser(request())).toEqual(unavailable);
    h.resolve.mockResolvedValue({ user: profile, session: {} }); h.csrf.mockImplementation(() => { throw reason; }); expect(await requireHttpUser(request({ method: "POST" }))).toEqual(unavailable);
    h.audit.mockImplementation(() => { throw reason; }); expect(await requireHttpUser(request())).toEqual(unavailable);
  });

  it("catches dependency-spread getter failures while retaining option-destructuring rejection", async () => {
    const reason = new Error("getter failure"), deps = { get authGetUserStatus() { throw reason; } };
    expect(await requireHttpUser(request(), {}, deps)).toEqual(unavailable); expect(h.resolve).not.toHaveBeenCalled();
    await expect(requireHttpUser(request(), { get alwaysCsrf() { throw reason; } })).rejects.toBe(reason);
    await expect(requireHttpUser(request(), null)).rejects.toBeInstanceOf(TypeError);
  });

  it("awaits resolver completion and does not expose success early", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }); h.resolve.mockReturnValue(held); let settled = false;
    const pending = requireHttpUser(request()).then(result => { settled = true; return result; });
    await Promise.resolve(); expect(settled).toBe(false); release({ user: profile, identity });
    expect((await pending).user).toBe(profile); expect(settled).toBe(true);
  });
});
