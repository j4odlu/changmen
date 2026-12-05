import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readJsonBody, jsonResponse } from "./body.ts";
import { sendUnhandledError, catchErrors } from "./errors.ts";
import { getCorsAllowedOrigins, resolveCorsAllowOrigin, applyCorsHeaders, tryHandleCorsPreflight } from "./cors.ts";
import { applySecurityHeaders } from "./security_headers.ts";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const incoming = () => Object.assign(new EventEmitter(), { destroy: vi.fn() });
const outgoing = () => ({ writeHead: vi.fn(), end: vi.fn(), setHeader: vi.fn(), headersSent: false });
const parse = async chunks => { const req = incoming(), result = readJsonBody(req); for (const chunk of chunks) req.emit("data", chunk); req.emit("end"); return result; };

describe("HTTP body behavior", () => {
  it("preserves empty bodies and every JSON value without object-only validation", async () => {
    const first = await parse([]), second = await parse([]);
    expect(first).toEqual({}); expect(first).not.toBe(second);
    for (const value of [null, true, 7, "text", [1, 2], { keep: true }]) expect(await parse([JSON.stringify(value)])).toEqual(value);
  });

  it("keeps per-chunk String conversion including split multibyte Buffer behavior", async () => {
    expect(await parse([Buffer.from('{"keep":'), "true}"])).toEqual({ keep: true });
    const bytes = Buffer.from('{"text":"汉"}'), split = Buffer.byteLength('{"text":"') + 1;
    const chunks = [bytes.subarray(0, split), bytes.subarray(split)];
    const expected = JSON.parse(String(chunks[0]) + String(chunks[1]));
    expect(await parse(chunks)).toEqual(expected); expect(expected.text).not.toBe("汉");
  });

  it("retains the string-length limit, exact boundary and repeated destroy calls after overflow", async () => {
    const exact = JSON.stringify("x".repeat(999_998)); expect(exact.length).toBe(1_000_000);
    expect((await parse([exact])).length).toBe(999_998);
    const multibyte = JSON.stringify("汉".repeat(400_000)); expect(Buffer.byteLength(multibyte)).toBeGreaterThan(1_000_000);
    expect((await parse([Buffer.from(multibyte)])).length).toBe(400_000);
    const req = incoming(), result = readJsonBody(req).catch(error => error);
    req.emit("data", " ".repeat(1_000_001)); req.emit("data", " "); req.emit("end");
    expect((await result).message).toBe("body too large"); expect(req.destroy).toHaveBeenCalledTimes(2);
    expect(req.destroy.mock.contexts).toEqual([req, req]);
  });

  it("preserves invalid JSON errors, stream reasons and first-settlement precedence", async () => {
    await expect(parse([" "])).rejects.toThrow("invalid JSON body");
    await expect(parse(["{"])).rejects.toThrow("invalid JSON body");
    const reason = { stream: "failure" }, req = incoming(), result = readJsonBody(req).catch(error => error);
    req.emit("error", reason); req.emit("data", "null"); req.emit("end"); expect(await result).toBe(reason);
    const completed = incoming(), success = readJsonBody(completed); completed.emit("end"); completed.emit("error", reason);
    expect(await success).toEqual({});
  });

  it("registers listeners in order and converts registration throws into promise rejections", async () => {
    const trace = [], reason = new Error("listener registration"), req = { on(event) { expect(this).toBe(req); trace.push(event); if (event === "end") throw reason; } };
    const result = readJsonBody(req); expect(result).toBeInstanceOf(Promise);
    await expect(result).rejects.toBe(reason); expect(trace).toEqual(["data", "end"]);
    const normal = incoming(); const pending = readJsonBody(normal); expect(normal.eventNames()).toEqual(["data", "end", "error"]); normal.emit("end"); await pending;
  });
});

describe("HTTP JSON and error responses", () => {
  it("writes headers before serialization and preserves response receivers and exact JSON bytes", () => {
    const trace = [], res = { writeHead(...args) { expect(this).toBe(res); trace.push(["head", ...args]); }, end(body) { expect(this).toBe(res); trace.push(["end", body]); } };
    const body = { toJSON() { trace.push(["serialize"]); return { 中文: "ok" }; } };
    expect(jsonResponse(res, 201, body)).toBeUndefined();
    expect(trace).toEqual([["head", 201, { "Content-Type": "application/json; charset=utf-8" }], ["serialize"], ["end", '{"中文":"ok"}']]);
  });

  it("preserves unsupported JSON values and response/serialization failures after partial writes", () => {
    const res = outgoing(); jsonResponse(res, 200, undefined); expect(res.end).toHaveBeenCalledWith(undefined);
    for (const value of [1n, (() => { const cycle = {}; cycle.self = cycle; return cycle; })()]) {
      const target = outgoing(); expect(() => jsonResponse(target, 200, value)).toThrow(TypeError);
      expect(target.writeHead).toHaveBeenCalledTimes(1); expect(target.end).not.toHaveBeenCalled();
    }
    const reason = new Error("write failed"), body = { toJSON: vi.fn() }, target = outgoing(); target.writeHead.mockImplementation(() => { throw reason; });
    expect(() => jsonResponse(target, 200, body)).toThrow(reason); expect(body.toJSON).not.toHaveBeenCalled();
    const ended = outgoing(); ended.end.mockImplementation(() => { throw reason; }); expect(() => jsonResponse(ended, 200, {})).toThrow(reason);
  });

  it("retains Error identity in logs, non-Error coercion and fallback messages", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {}), req = { reqId: "id", url: "/path" }, original = new Error("original");
    const res = outgoing(); sendUnhandledError(req, res, original);
    expect(log).toHaveBeenLastCalledWith("[server]", "id", "/path", original);
    expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ success: 0, msg: "original", info: null });
    for (const [value, message] of [[new Error(""), "服务器错误"], [null, "null"], [undefined, "undefined"], [Symbol("failure"), "Symbol(failure)"]]) {
      const target = outgoing(); sendUnhandledError({ url: "/path" }, target, value); expect(JSON.parse(target.end.mock.calls[0][0]).msg).toBe(message);
    }
  });

  it("logs before inspecting headersSent and leaves already-started responses alone", () => {
    const trace = [], reason = new Error("logger failure"); vi.spyOn(console, "error").mockImplementation(() => { trace.push("log"); });
    const res = { get headersSent() { trace.push("headers"); return true; }, get writeHead() { throw new Error("must not write"); } };
    sendUnhandledError({}, res, "failure"); expect(trace).toEqual(["log", "headers"]);
    console.error.mockImplementation(() => { throw reason; });
    expect(() => sendUnhandledError({}, { get headersSent() { throw new Error("must not inspect"); } }, "failure")).toThrow(reason);
  });

  it("awaits next, ignores successful return values, and propagates failures from its error response", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = outgoing(); expect(await catchErrors({}, res, async () => 42)).toBeUndefined(); expect(res.writeHead).not.toHaveBeenCalled();
    for (const next of [() => { throw "failure"; }, () => Promise.reject("failure"), () => ({ then(_resolve, reject) { reject("failure"); } })]) {
      const target = outgoing(); expect(await catchErrors({}, target, next)).toBeUndefined(); expect(JSON.parse(target.end.mock.calls[0][0]).msg).toBe("failure");
    }
    const reason = new Error("cannot respond"), target = outgoing(); target.end.mockImplementation(() => { throw reason; });
    await expect(catchErrors({}, target, () => Promise.reject("failure"))).rejects.toBe(reason);
  });
});

describe("HTTP CORS and security headers", () => {
  it("reads CORS configuration dynamically and preserves separators, slash trimming and fresh sets", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", " https://one///; https://two/\nhttps://one/ ");
    const first = getCorsAllowedOrigins(); expect([...first]).toEqual(["https://one", "https://two"]); first.add("https://local");
    expect(getCorsAllowedOrigins().has("https://local")).toBe(false);
    expect(resolveCorsAllowOrigin({ headers: { origin: " https://one/// " } })).toBe("https://one");
    expect(resolveCorsAllowOrigin({ headers: { origin: ["https://two"] } })).toBe("https://two");
    expect(resolveCorsAllowOrigin({ headers: { origin: "HTTPS://one" } })).toBeNull();
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "/"); expect([...getCorsAllowedOrigins()]).toEqual([]);
  });

  it("preserves CORS header order and overwrites Vary with its existing value", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://one"); const res = outgoing();
    expect(applyCorsHeaders({ headers: { origin: "https://one" } }, res)).toBe(true);
    expect(res.setHeader.mock.calls).toEqual([
      ["Access-Control-Allow-Origin", "https://one"], ["Access-Control-Allow-Credentials", "true"], ["Vary", "Origin"],
      ["Access-Control-Allow-Methods", "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS"],
      ["Access-Control-Allow-Headers", "Content-Type, token, Token, Authorization, X-Requested-With, X-CSRF-Token, X-Changmen-Auth, x-proxy-url, x-proxy-origin, x-proxy-token"],
      ["Access-Control-Max-Age", "86400"],
    ]);
    const blocked = outgoing(); expect(applyCorsHeaders({ headers: { origin: "https://other" } }, blocked)).toBe(false); expect(blocked.setHeader).not.toHaveBeenCalled();
  });

  it("keeps preflight method normalization, no-Origin skips, and 204/403 responses", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://one");
    for (const method of [undefined, "GET", " OPTIONS "]) expect(tryHandleCorsPreflight({ method, get headers() { throw new Error("unused headers"); } }, outgoing())).toBe(false);
    const noOrigin = outgoing(); expect(tryHandleCorsPreflight({ method: "OPTIONS", headers: { origin: " " } }, noOrigin)).toBe(false); expect(noOrigin.writeHead).not.toHaveBeenCalled();
    const allowed = outgoing(); expect(tryHandleCorsPreflight({ method: "options", headers: { origin: "https://one" } }, allowed)).toBe(true); expect(allowed.writeHead).toHaveBeenCalledWith(204); expect(allowed.end).toHaveBeenCalledWith();
    const denied = outgoing(); expect(tryHandleCorsPreflight({ method: "OPTIONS", headers: { origin: "https://other" } }, denied)).toBe(true); expect(denied.writeHead).toHaveBeenCalledWith(403, { "Content-Type": "application/json; charset=utf-8" }); expect(denied.end).toHaveBeenCalledWith('{"error":"cors origin not allowed"}');
  });

  it("propagates header failures without completing later CORS writes", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://one"); const reason = new Error("header failure"), res = outgoing();
    res.setHeader.mockImplementation(name => { if (name === "Vary") throw reason; });
    expect(() => applyCorsHeaders({ headers: { origin: "https://one" } }, res)).toThrow(reason);
    expect(res.setHeader.mock.calls.map(([name]) => name)).toEqual(["Access-Control-Allow-Origin", "Access-Control-Allow-Credentials", "Vary"]);
    expect(res.writeHead).not.toHaveBeenCalled();
  });

  it("preserves all security header values, order and exact production-only HSTS behavior", () => {
    const poison = new Proxy({}, { get() { throw new Error("unused request"); } });
    for (const mode of [undefined, "development", "PRODUCTION", "production"]) {
      vi.stubEnv("NODE_ENV", mode); const res = outgoing(); expect(applySecurityHeaders(poison, res)).toBeUndefined();
      const expected = [["X-Content-Type-Options", "nosniff"], ["X-Frame-Options", "DENY"], ["Referrer-Policy", "no-referrer"], ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"], ["Content-Security-Policy-Report-Only", "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'"]];
      if (mode === "production") expected.push(["Strict-Transport-Security", "max-age=31536000; includeSubDomains"]);
      expect(res.setHeader.mock.calls).toEqual(expected);
    }
  });

  it("stops security header writes on the original failure", () => {
    const reason = new Error("security header failure"), res = outgoing(); res.setHeader.mockImplementation(name => { if (name === "X-Frame-Options") throw reason; });
    expect(() => applySecurityHeaders({}, res)).toThrow(reason); expect(res.setHeader.mock.calls.map(([name]) => name)).toEqual(["X-Content-Type-Options", "X-Frame-Options"]);
  });
});
