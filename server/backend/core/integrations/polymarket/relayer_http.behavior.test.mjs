import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ auth: vi.fn(), sign: vi.fn(), status: vi.fn(), url: vi.fn() }));
vi.mock("../../auth/http_identity.js", () => ({ requireHttpUser: h.auth }));
vi.mock("./relayer_sign.js", () => ({ signPolymarketRelayerRequest: h.sign, getPolymarketRelayerPublicStatus: h.status }));
vi.mock("./relayer_config.js", () => ({ getPolymarketRelayerUrl: h.url }));
import { handlePolymarketRelayerSign, handlePolymarketRelayerStatus } from "./relayer_http.js";
const response = () => ({ writeHead: vi.fn(), end: vi.fn() });
beforeEach(() => {
  for (const mock of Object.values(h)) mock.mockReset();
  h.auth.mockResolvedValue({ user: { id: "owner" } }); h.sign.mockResolvedValue({ ok: true, headers: { SYNTHETIC: "header" } });
  h.status.mockReturnValue({ configured: true, authMode: "builder_hmac", signSdk: "unified" }); h.url.mockReturnValue("https://synthetic.invalid");
});
describe("Relayer HTTP compatibility", () => {
  const invalid = [];
  for (const method of [undefined, "", "HEAD", "DELETE", "OPTIONS", "get", "post"]) for (const kind of ["sign", "status"]) invalid.push([kind, method]);
  it.each(invalid)("keeps method rejection before authentication: %s %j", async (kind, method) => {
    const res = response(), read = vi.fn(); const fn = kind === "sign" ? handlePolymarketRelayerSign : handlePolymarketRelayerStatus;
    expect(await fn({ method, headers: {} }, res, read)).toBe(true); expect(res.writeHead).toHaveBeenCalledWith(405, { "Content-Type": "application/json; charset=utf-8" }); expect(res.end).toHaveBeenCalledWith(JSON.stringify({ error: "method not allowed" })); expect(h.auth).not.toHaveBeenCalled(); expect(read).not.toHaveBeenCalled(); expect(h.sign).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled();
  });
  const authErrors = [];
  for (const kind of ["sign", "status"]) for (const status of [401, 403, 503]) authErrors.push([kind, status]);
  it.each(authErrors)("passes unified authentication errors through unchanged: %s %s", async (kind, status) => {
    const body = Object.freeze({ error: "synthetic auth", code: "SYNTHETIC" }), req = Object.freeze({ method: kind === "sign" ? "POST" : "GET", headers: Object.freeze({ cookie: "synthetic-session" }) }), res = response(), read = vi.fn();
    h.auth.mockResolvedValue({ error: { status, body } }); const fn = kind === "sign" ? handlePolymarketRelayerSign : handlePolymarketRelayerStatus;
    expect(await fn(req, res, read)).toBe(true); expect(h.auth).toHaveBeenCalledExactlyOnceWith(req); expect(res.writeHead.mock.calls[0][0]).toBe(status); expect(res.end).toHaveBeenCalledWith(JSON.stringify(body)); expect(read).not.toHaveBeenCalled(); expect(h.sign).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled();
  });
  it.each([Error("synthetic bad JSON"), Error(""), {}, "raw string"])("retains the existing read-error status and message: %j", async error => {
    const res = response(); await handlePolymarketRelayerSign({ method: "POST", headers: {} }, res, vi.fn().mockRejectedValue(error)); expect(res.writeHead.mock.calls[0][0]).toBe(400); expect(res.end).toHaveBeenCalledWith(JSON.stringify({ error: error.message || "invalid JSON body" })); expect(h.sign).not.toHaveBeenCalled();
  });
  it("keeps null read errors as the original property-access exception", async () => {
    const res = response(); await expect(handlePolymarketRelayerSign({ method: "POST", headers: {} }, res, vi.fn().mockRejectedValue(null))).rejects.toThrow(TypeError); expect(res.writeHead.mock.calls[0][0]).toBe(400); expect(res.end).not.toHaveBeenCalled();
  });
  it.each([["Relayer 未配置", 503], ["未配置: synthetic", 503], ["缺少 method 或 path", 400], ["synthetic rejection", 400]])("retains signing failure response mapping: %s", async (msg, status) => {
    h.sign.mockResolvedValue({ ok: false, msg }); const res = response(); expect(await handlePolymarketRelayerSign({ method: "POST", headers: {} }, res, async () => ({}))).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(status); expect(res.end).toHaveBeenCalledWith(JSON.stringify({ error: msg }));
  });
  it("passes the request, payload and signed header fields without new normalization", async () => {
    const req = Object.freeze({ method: "POST", headers: Object.freeze({ cookie: "synthetic-session" }) }), payload = Object.freeze({ method: "post", path: "/synthetic", body: "raw" }), read = vi.fn(async () => payload), headers = Object.freeze({ KEY: "synthetic", TIMESTAMP: "1", marker: 0 }), res = response();
    h.sign.mockResolvedValue({ ok: true, headers }); expect(await handlePolymarketRelayerSign(req, res, read)).toBe(true); expect(read).toHaveBeenCalledExactlyOnceWith(req); expect(h.sign).toHaveBeenCalledExactlyOnceWith(payload); expect(res.writeHead).toHaveBeenCalledExactlyOnceWith(200, { "Content-Type": "application/json; charset=utf-8" }); expect(res.end).toHaveBeenCalledExactlyOnceWith(JSON.stringify(headers));
  });
  it("returns the existing public status fields and current Relayer URL", async () => {
    const res = response(); expect(await handlePolymarketRelayerStatus({ method: "GET", headers: {} }, res)).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(200); expect(JSON.parse(res.end.mock.calls[0][0])).toEqual({ configured: true, authMode: "builder_hmac", signSdk: "unified", relayerUrl: "https://synthetic.invalid" }); expect(h.sign).not.toHaveBeenCalled(); expect(h.status).toHaveBeenCalledExactlyOnceWith(); expect(h.url).toHaveBeenCalledExactlyOnceWith();
  });
  it.each(["sign", "status"])("propagates authentication rejection outside the body catch: %s", async kind => {
    const failure = Error("synthetic auth rejection"), res = response(), read = vi.fn(); h.auth.mockRejectedValue(failure); const fn = kind === "sign" ? handlePolymarketRelayerSign : handlePolymarketRelayerStatus;
    await expect(fn({ method: kind === "sign" ? "POST" : "GET", headers: {} }, res, read)).rejects.toBe(failure); expect(read).not.toHaveBeenCalled(); expect(res.writeHead).not.toHaveBeenCalled();
  });
  it("propagates signing rejection without inventing an HTTP response", async () => {
    const failure = Error("synthetic sign rejection"), res = response(); h.sign.mockRejectedValue(failure); await expect(handlePolymarketRelayerSign({ method: "POST", headers: {} }, res, async () => ({}))).rejects.toBe(failure); expect(res.end).not.toHaveBeenCalled();
  });
  it("awaits authentication and body parsing sequentially before signing and responding", async () => {
    const trace = []; let authenticate, parse; const auth = new Promise(done => { authenticate = done; }), body = new Promise(done => { parse = done; });
    h.auth.mockImplementation(() => { trace.push("auth"); return auth; }); const read = vi.fn(() => { trace.push("read"); return body; }); h.sign.mockImplementation(async payload => { trace.push(["sign", payload]); return { ok: true, headers: {} }; });
    const res = { writeHead: () => trace.push("head"), end: () => trace.push("end") }, pending = handlePolymarketRelayerSign({ method: "POST", headers: {} }, res, read);
    expect(trace).toEqual(["auth"]); authenticate({ user: { id: "owner" } }); for (let i = 0; i < 4; i++) await Promise.resolve(); expect(trace).toEqual(["auth", "read"]); parse("raw"); expect(await pending).toBe(true); expect(trace).toEqual(["auth", "read", ["sign", "raw"], "head", "end"]);
  });
});
