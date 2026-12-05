import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ bypass: vi.fn(), token: vi.fn(), enabled: vi.fn(), cookie: vi.fn(), cert: vi.fn(), resolve: vi.fn(), csrf: vi.fn(), db: { authResolveBrowserSession: vi.fn(), authGetUserStatus: vi.fn(), authorizeClientCertificate: vi.fn(), authBrowserSession: vi.fn() }, get: vi.fn(), load: vi.fn() }));
vi.mock("@changmen/db", () => h.db);
vi.mock("../db/store.js", () => ({ getProfileById: h.get, loadProfileById: h.load }));
vi.mock("../auth/request_auth.js", () => ({ resolveRequestAuth: h.resolve }));
vi.mock("../auth/browser_session.js", () => ({ browserSessionEnabled: h.enabled, readBrowserSessionCookie: h.cookie }));
vi.mock("../shared/client_cert_gate.js", () => ({ clientCertificateAudit: h.cert }));
vi.mock("../auth/web_session_security.js", () => ({ validSessionCsrf: h.csrf }));
vi.mock("@changmen/matcher/ui/matcher_auth.js", () => ({ getRequestToken: h.token, isMatcherAuthBypassed: h.bypass }));
import { resolveMatcherUser, canAccessMatcherUi, validSessionCsrf } from "./auth.js";
let user, session;
beforeEach(() => { vi.resetAllMocks(); user = { id: "owner", role: "leader" }; session = { id: "session" }; h.token.mockReturnValue(""); h.enabled.mockReturnValue(true); h.cookie.mockReturnValue("opaque"); h.cert.mockReturnValue({ certCn: "owner" }); h.resolve.mockResolvedValue({ user, session }); });
afterEach(() => vi.restoreAllMocks());
const request = () => ({ headers: { "x-forwarded-for": " forwarded , ignored", "user-agent": "agent", "x-changmen-auth": "cookie" }, socket: { remoteAddress: "socket-ip" } });

describe("backend matcher authentication adapter behavior", () => {
  it("short-circuits all request and dependency reads under development bypass", async () => {
    h.bypass.mockReturnValue(true); const broken = { get headers() { throw Error("unused request"); } };
    expect(await resolveMatcherUser(broken, null, null)).toEqual({ user: { userName: "__skip_auth__" }, bypassed: true }); expect(h.token).not.toHaveBeenCalled(); expect(h.resolve).not.toHaveBeenCalled();
  });
  it("uses unified defaults when only the host provides a token lookup", async () => {
    const req = request(), host = { getUserByToken: vi.fn() }; h.token.mockReturnValue("raw-token"); const result = await resolveMatcherUser(req, {}, host);
    expect(result).toEqual({ user, bypassed: false, temporary: false, session }); expect(result.user).toBe(user); expect(result.session).toBe(session); expect(host.getUserByToken).not.toHaveBeenCalled();
    expect(h.resolve).toHaveBeenCalledWith({ token: "raw-token", browserSessionToken: "opaque", action: "Matcher", audit: { clientIp: "forwarded", certCn: "owner", userAgent: "agent" }, protocol: "cookie" }, { authResolveBrowserSession: h.db.authResolveBrowserSession, authGetUserStatus: h.db.authGetUserStatus, authorizeClientCertificate: h.db.authorizeClientCertificate, getProfileById: h.get, loadProfileById: h.load });
  });
  it("preserves audit spread order, user-agent override and nested references", async () => {
    const nested = {}, req = request(); req.headers["x-forwarded-for"] = " ,ignored"; h.cert.mockReturnValue({ clientIp: "cert-ip", userAgent: "cert-agent", nested });
    await resolveMatcherUser(req); const input = h.resolve.mock.calls[0][0]; expect(input.audit).toEqual({ clientIp: "cert-ip", userAgent: "agent", nested }); expect(input.audit.nested).toBe(nested);
    h.cert.mockReturnValue({}); await resolveMatcherUser(req); expect(h.resolve.mock.calls[1][0].audit.clientIp).toBe("socket-ip");
  });
  it("skips Cookie reading when browser sessions are disabled and preserves temporary mapping", async () => {
    h.enabled.mockReturnValue(false); h.resolve.mockResolvedValue({ user: null, failure: { code: "TEMPORARY_UNAVAILABLE" } });
    expect(await resolveMatcherUser(request())).toEqual({ user: null, bypassed: false, temporary: true, session: undefined }); expect(h.cookie).not.toHaveBeenCalled(); expect(h.resolve.mock.calls[0][0].browserSessionToken).toBe("");
    h.resolve.mockResolvedValue({ user: null, failure: { code: "SESSION_REVOKED" } }); expect(await resolveMatcherUser(request())).toEqual({ user: null, bypassed: false, temporary: false, session: undefined });
  });
  it("preserves legacy token priority, injected lookup priority and unbound function calls", async () => {
    h.token.mockReturnValue("token"); const dependency = vi.fn(function (token) { expect(this).toBeUndefined(); expect(token).toBe("token"); return user; }), host = { getUserByToken: vi.fn() };
    const deps = { getUserByToken: dependency, authBrowserSession: vi.fn() };
    expect((await resolveMatcherUser(request(), deps, host)).user).toBe(user); expect(host.getUserByToken).not.toHaveBeenCalled(); expect(deps.authBrowserSession).not.toHaveBeenCalled(); expect(h.enabled).not.toHaveBeenCalled(); expect(h.resolve).not.toHaveBeenCalled();
  });
  it("uses host fallback only after legacy selection and awaits its result", async () => {
    h.token.mockReturnValue("token"); let release; const held = new Promise(resolve => { release = resolve; }), lookup = vi.fn(() => held); let settled = false;
    const pending = resolveMatcherUser(request(), { authBrowserSession: vi.fn() }, { getUserByToken: lookup }).then(value => { settled = true; return value; }); await Promise.resolve(); expect(settled).toBe(false); release(user); expect((await pending).user).toBe(user); expect(lookup).toHaveBeenCalledWith("token");
  });
  it("skips restore when no Cookie exists or sessions are disabled", async () => {
    const restore = vi.fn(), lookup = vi.fn(); h.cookie.mockReturnValue(""); expect(await resolveMatcherUser(request(), { authBrowserSession: restore, getUserByToken: lookup })).toEqual({ user: null, bypassed: false });
    h.enabled.mockReturnValue(false); h.cookie.mockClear(); expect(await resolveMatcherUser(request(), { getUserByToken: lookup })).toEqual({ user: null, bypassed: false }); expect(h.cookie).not.toHaveBeenCalled(); expect(restore).not.toHaveBeenCalled(); expect(lookup).not.toHaveBeenCalled();
  });
  it("uses default DB restore when only token lookup is injected and preserves absent/empty access tokens", async () => {
    const lookup = vi.fn(() => user); h.db.authBrowserSession.mockResolvedValue({ accessToken: "" }); expect((await resolveMatcherUser(request(), { getUserByToken: lookup })).user).toBe(user); expect(lookup).toHaveBeenCalledWith("");
    h.db.authBrowserSession.mockResolvedValue({ accessToken: undefined }); await resolveMatcherUser(request(), { getUserByToken: lookup }); expect(lookup).toHaveBeenLastCalledWith(undefined);
    h.db.authBrowserSession.mockResolvedValue({}); expect(await resolveMatcherUser(request(), { getUserByToken: lookup })).toEqual({ user: null, bypassed: false }); expect(lookup).toHaveBeenCalledTimes(2);
  });
  it("preserves temporary precedence, inherited accessToken and restore receiver", async () => {
    const lookup = vi.fn(() => user), restore = vi.fn(function (_token, audit) { expect(this).toBeUndefined(); expect(audit.userAgent).toBe("agent"); return { temporary: true, accessToken: "ignored" }; });
    expect(await resolveMatcherUser(request(), { authBrowserSession: restore, getUserByToken: lookup })).toEqual({ user: null, bypassed: false, temporary: true }); expect(lookup).not.toHaveBeenCalled();
    restore.mockResolvedValue(Object.create({ accessToken: "inherited" })); await resolveMatcherUser(request(), { authBrowserSession: restore, getUserByToken: lookup }); expect(lookup).toHaveBeenCalledWith("inherited");
  });
  it("propagates resolver, restore, lookup and invalid dependency errors", async () => {
    const reason = Error("failure"); h.resolve.mockRejectedValueOnce(reason); await expect(resolveMatcherUser(request())).rejects.toBe(reason);
    await expect(resolveMatcherUser(request(), { authBrowserSession() { throw reason; } })).rejects.toBe(reason);
    h.token.mockReturnValue("token"); await expect(resolveMatcherUser(request(), { getUserByToken() { throw reason; } })).rejects.toBe(reason);
    await expect(resolveMatcherUser(request(), { authBrowserSession: () => ({}) })).rejects.toBeInstanceOf(TypeError);
    await expect(resolveMatcherUser(request(), null)).rejects.toBeInstanceOf(TypeError);
  });
  it("retains dependency getter short circuit and branch read counts", async () => {
    const trace = [], lookup = () => user, deps = { get authBrowserSession() { trace.push("restore"); return () => ({}); }, get getUserByToken() { trace.push("lookup"); return lookup; } };
    h.token.mockReturnValue("token"); await resolveMatcherUser(request(), deps); expect(trace).toEqual(["restore", "lookup"]);
    trace.length = 0; const normal = { get authBrowserSession() { trace.push("restore"); return undefined; }, get getUserByToken() { trace.push("lookup"); return undefined; } }; await resolveMatcherUser(request(), normal); expect(trace).toEqual(["restore", "lookup"]);
  });
  it("keeps permission checks and the exact shared CSRF function export", () => {
    expect(validSessionCsrf).toBe(h.csrf); for (const [profile, allowed] of [[{ role: "admin" }, true], [{ role: "leader" }, true], [{ is_admin: 1 }, true], [{ is_admin: "1" }, false], [null, false], [{ role: "user" }, false]]) expect(canAccessMatcherUi(profile)).toBe(allowed);
  });
});
