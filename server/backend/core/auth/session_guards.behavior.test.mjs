import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const devPort = vi.hoisted(() => vi.fn(() => 6107));
vi.mock("@changmen/storage/dev_web_config", () => ({ readDevWebPort: devPort }));
import * as cookies from "./browser_session.js";
import * as guards from "./web_session_security.js";

beforeEach(() => devPort.mockReset().mockReturnValue(6107));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const session = { id: "browser", jwtSessionId: "epoch" };
const response = () => ({ setHeader: vi.fn() });

describe("browser session Cookie behavior", () => {
  it("reads normalized mode and exact production cookie names dynamically", () => {
    for (const [mode, enabled] of [[undefined, true], ["", true], ["jwt", true], [" COOKIE ", true], [" Legacy ", false], ["OFF", false], ["unexpected", true]]) {
      vi.stubEnv("AUTH_MODE", mode); expect(cookies.browserSessionEnabled()).toBe(enabled);
    }
    for (const mode of [undefined, "development", "PRODUCTION", "production"]) {
      vi.stubEnv("NODE_ENV", mode); expect(cookies.browserSessionCookieName()).toBe(mode === "production" ? "__Host-cm_session" : "cm_session");
    }
  });

  it("keeps the first matching cookie, percent decoding and malformed-value early return", () => {
    for (const [raw, expected] of [["x=1; cm_session=a%3Db%20c; cm_session=later", "a=b c"], ["cm_session=%ZZ; cm_session=valid", ""], ["CM_SESSION=wrong; cm_session=right", "right"], ["cm_session; x=1", ""], ['cm_session="quoted"', '"quoted"'], [" cm_session = value=tail ", "value=tail"]]) expect(cookies.readCookie({ headers: { cookie: raw } }, "cm_session")).toBe(expected);
    expect(cookies.readCookie(undefined, "cm_session")).toBe(""); expect(cookies.readCookie(null, "cm_session")).toBe("");
    expect(cookies.readCookie({ headers: { cookie: "7=value" } }, 7)).toBe("");
  });

  it("retains Cookie header coercion and original conversion failures", () => {
    const trace = [], req = { headers: { cookie: { toString() { trace.push("cookie"); return "cm_session=value"; } } } };
    expect(cookies.readCookie(req, "cm_session")).toBe("value"); expect(trace).toEqual(["cookie"]);
    const reason = new Error("cookie conversion");
    expect(() => cookies.readCookie({ headers: { cookie: { toString() { throw reason; } } } }, "cm_session")).toThrow(reason);
  });

  it("preserves exact dual-mode Cookie bytes and expiry rounding without sanitizing malformed expiry", () => {
    vi.stubEnv("AUTH_MODE", "dual"); vi.stubEnv("NODE_ENV", "development"); vi.spyOn(Date, "now").mockReturnValue(1_000);
    for (const [expiresAt, maxAge] of [[2_999, "1"], [1_999, "0"], [null, "0"], [undefined, "NaN"], [Infinity, "Infinity"]]) {
      const res = response(); expect(cookies.setBrowserSessionCookie(res, "a=b c", expiresAt)).toBeUndefined();
      expect(res.setHeader).toHaveBeenCalledWith("Set-Cookie", `cm_session=a%3Db%20c; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`);
      expect(res.setHeader.mock.contexts).toEqual([res]);
    }
    const reason = new Error("header write"), res = response(); res.setHeader.mockImplementation(() => { throw reason; });
    expect(() => cookies.setBrowserSessionCookie(res, "token", 2_000)).toThrow(reason);
  });

  it("uses the fixed Cookie-only lifetime without reading expiry or the clock and clears exact attributes", () => {
    vi.stubEnv("AUTH_MODE", " cookie "); vi.stubEnv("NODE_ENV", "production");
    vi.spyOn(Date, "now").mockImplementation(() => { throw new Error("unused clock"); });
    const expiry = { valueOf() { throw new Error("unused expiry"); } }, res = response();
    cookies.setBrowserSessionCookie(res, "token", expiry);
    expect(res.setHeader).toHaveBeenLastCalledWith("Set-Cookie", "__Host-cm_session=token; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict; Secure");
    expect(cookies.clearBrowserSessionCookie(res)).toBeUndefined();
    expect(res.setHeader).toHaveBeenLastCalledWith("Set-Cookie", "__Host-cm_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict; Secure");
  });
});

describe("session security helper behavior", () => {
  it("keeps the exact enable flag and secret character-length boundary", () => {
    for (const flag of [undefined, "", "0", "true", " 1 ", "1"]) for (const secret of [undefined, "x".repeat(31), "x".repeat(32), "汉".repeat(16), " ".repeat(32)]) {
      vi.stubEnv("WEB_AUTH_COOKIE_ENABLED", flag); vi.stubEnv("WEB_AUTH_CSRF_SECRET", secret);
      expect(guards.webCookieEnabled()).toBe(flag === "1" && String(secret || "").length >= 32);
    }
  });

  it("preserves explicit origin matching, configuration trimming and empty-list-entry behavior", () => {
    vi.stubEnv("WEB_AUTH_ORIGINS", " https://one ,https://two,");
    for (const [origin, allowed] of [["https://one", true], ["https://two", true], [" https://one ", false], ["https://one/", false], ["HTTPS://one", false], [undefined, true], ["null", false]]) expect(guards.validAuthOrigin({ headers: { origin } })).toBe(allowed);
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("WEB_AUTH_ORIGINS", undefined);
    expect(guards.validAuthOrigin({ headers: { origin: "https://changmen.fun" } })).toBe(true);
    expect(guards.validAuthOrigin({ headers: { origin: "https://www.changmen.fun" } })).toBe(false);
    expect(guards.validAuthOrigin({ headers: {} })).toBe(false);
  });

  it("loads local origins lazily once and retains the original port snapshot", async () => {
    vi.resetModules(); const fresh = await import("./web_session_security.js");
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("WEB_AUTH_ORIGINS", undefined);
    expect(fresh.validAuthOrigin({ headers: { origin: "https://changmen.fun" } })).toBe(true); expect(devPort).not.toHaveBeenCalled();
    vi.stubEnv("NODE_ENV", "development"); vi.stubEnv("WEB_AUTH_ORIGINS", "https://explicit");
    expect(fresh.validAuthOrigin({ headers: { origin: "https://explicit" } })).toBe(true); expect(devPort).not.toHaveBeenCalled();
    vi.stubEnv("WEB_AUTH_ORIGINS", undefined); vi.stubEnv("PORT", "4717");
    expect(fresh.validAuthOrigin({ headers: { origin: "http://localhost:6107" } })).toBe(true); expect(devPort).toHaveBeenCalledTimes(1);
    vi.stubEnv("PORT", "4718"); devPort.mockReturnValue(6108);
    expect(fresh.validAuthOrigin({ headers: { origin: "http://127.0.0.1:4717" } })).toBe(true);
    expect(fresh.validAuthOrigin({ headers: { origin: "http://localhost:6108" } })).toBe(false);
    expect(fresh.validAuthOrigin({ headers: { origin: "http://localhost:4718" } })).toBe(false); expect(devPort).toHaveBeenCalledTimes(1);
  });

  it("retains the HMAC fixture, session/epoch binding and dynamic secret rotation", () => {
    vi.stubEnv("WEB_AUTH_CSRF_SECRET", "x".repeat(32));
    const token = guards.sessionCsrf(session); expect(token).toBe("QwGW8DiF5cSf9rfCTfuRmnsJwdoZFjQr4vGwdRz-tOU");
    expect(guards.sessionCsrf({ ...session, id: "other" })).not.toBe(token); expect(guards.sessionCsrf({ ...session, jwtSessionId: "other" })).not.toBe(token);
    vi.stubEnv("WEB_AUTH_CSRF_SECRET", "y".repeat(32)); expect(guards.sessionCsrf(session)).not.toBe(token);
  });

  it("returns before inspecting a session with a short secret but retains CSRF header reads", () => {
    vi.stubEnv("WEB_AUTH_CSRF_SECRET", "short");
    const poison = new Proxy({}, { get() { throw new Error("unused session"); } }); expect(guards.sessionCsrf(poison)).toBe("");
    const trace = [], req = { headers: { get "x-csrf-token"() { trace.push("token"); return "actual"; }, get origin() { throw new Error("unused origin"); } } };
    expect(guards.validSessionCsrf(req, poison)).toBe(false); expect(trace).toEqual(["token"]);
  });

  it("checks origin before byte length and calls timing-safe comparison only for matching lengths", () => {
    vi.stubEnv("WEB_AUTH_CSRF_SECRET", "x".repeat(32)); vi.stubEnv("WEB_AUTH_ORIGINS", "https://one");
    const token = guards.sessionCsrf(session), compare = vi.spyOn(crypto, "timingSafeEqual");
    for (const [origin, actual] of [["https://other", token], ["https://one", "short"], ["https://one", "汉".repeat(token.length)]]) expect(guards.validSessionCsrf({ headers: { origin, "x-csrf-token": actual } }, session)).toBe(false);
    expect(compare).not.toHaveBeenCalled();
    expect(guards.validSessionCsrf({ headers: { origin: "https://one", "x-csrf-token": token } }, session)).toBe(true); expect(compare).toHaveBeenCalledTimes(1);
    expect(guards.validSessionCsrf({ headers: { origin: "https://one", "x-csrf-token": "z".repeat(token.length) } }, session)).toBe(false); expect(compare).toHaveBeenCalledTimes(2);
  });

  it("keeps session getter order and comparison failures synchronous", () => {
    vi.stubEnv("WEB_AUTH_CSRF_SECRET", "x".repeat(32)); vi.stubEnv("WEB_AUTH_ORIGINS", "https://one");
    const trace = [], fields = { get id() { trace.push("id"); return "browser"; }, get jwtSessionId() { trace.push("epoch"); return "epoch"; } };
    const token = guards.sessionCsrf(fields); expect(trace).toEqual(["id", "epoch"]);
    const reason = new Error("compare failure"); vi.spyOn(crypto, "timingSafeEqual").mockImplementation(() => { throw reason; });
    expect(() => guards.validSessionCsrf({ headers: { origin: "https://one", "x-csrf-token": token } }, fields)).toThrow(reason);
  });

  it("preserves audit forwarding precedence, fallback addresses and String coercion", () => {
    expect(guards.browserAuthAudit({ headers: { "x-forwarded-for": " 203.0.113.8 , 10.0.0.1", "user-agent": ["one", "two"] }, socket: { remoteAddress: "::1" } })).toEqual({ clientIp: "203.0.113.8", userAgent: "one,two" });
    expect(guards.browserAuthAudit({ headers: { "x-forwarded-for": " , 203.0.113.8" }, socket: { remoteAddress: "::ffff:127.0.0.1" } })).toEqual({ clientIp: "::ffff:127.0.0.1", userAgent: "" });
    expect(guards.browserAuthAudit({ headers: {} })).toEqual({ clientIp: "", userAgent: "" });
  });
});
