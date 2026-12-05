import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ platform: vi.fn(), fetch: vi.fn() }));
vi.mock("../core/esport-api/store.js", () => ({ default: { getPlatform: (...args) => h.platform(...args) } }));
import { tryIaHttpProxy } from "./ia_http_proxy.js";
const url = path => "/esport/ia/proxy?path=" + encodeURIComponent(path);
function fixture(path = "/api/game/list", method = "GET") {
  const req = Object.assign(new EventEmitter(), { url: url(path), method, headers: { cookie: "synthetic-cookie", authorization: "synthetic-user-header" } });
  req.destroy = vi.fn(); const res = { writeHead: vi.fn(), end: vi.fn() }; return { req, res };
}
const payload = res => JSON.parse(res.end.mock.calls[0][0]);
beforeEach(() => {
  vi.resetAllMocks(); h.platform.mockReturnValue({ gateway: "https://ia.invalid///", token: "synthetic-token" });
  h.fetch.mockResolvedValue({ status: 206, headers: { get: () => "application/octet-stream" }, arrayBuffer: async () => Uint8Array.from([0, 255, 65]).buffer }); vi.stubGlobal("fetch", h.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("IA HTTP proxy compatibility", () => {
  it("leaves unrelated routes untouched before reading platform configuration", async () => {
    const { req, res } = fixture(); req.url = "/other?path=/api/game/list";
    expect(await tryIaHttpProxy(req, res)).toBe(false); expect(h.platform).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("requires the exact route pathname", async () => {
    for (const route of ["/esport/ia/proxy/", "/esport/IA/proxy", "/esport/ia/proxy-other"]) { const { req, res } = fixture(); req.url = route; expect(await tryIaHttpProxy(req, res)).toBe(false); }
  });
  it("keeps leading-slash normalization and uses only the first path query value", async () => {
    const { req, res } = fixture("api/game/list?x=1"); req.url += "&path=/ignored"; expect(await tryIaHttpProxy(req, res)).toBe(true);
    expect(h.fetch.mock.calls[0][0]).toBe("https://ia.invalid/api/game/list?x=1");
  });
  it("rejects invalid or missing paths with the same 400 response", async () => {
    for (const path of ["", "/api/Game/list", "/api/game", "/other"]) { const { req, res } = fixture(path); expect(await tryIaHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(400); expect(payload(res)).toEqual({ error: "invalid IA api path" }); }
    expect(h.platform).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("returns the original 503 response for missing gateways", async () => {
    for (const row of [null, {}, { gateway: "" }]) { h.platform.mockReturnValueOnce(row); const { req, res } = fixture(); expect(await tryIaHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(503); expect(payload(res)).toEqual({ error: "IA not configured" }); }
    expect(h.fetch).not.toHaveBeenCalled();
  });
  it("reads the current IA configuration on every request", async () => {
    const first = fixture(); await tryIaHttpProxy(first.req, first.res); h.platform.mockReturnValue({ gateway: "https://new.invalid/", token: "new-token" }); const second = fixture(); await tryIaHttpProxy(second.req, second.res);
    expect(h.platform.mock.calls).toEqual([["IA"], ["IA"]]); expect(h.fetch.mock.calls[1]).toEqual(["https://new.invalid/api/game/list", { method: "GET", headers: { token: "new-token" } }]);
  });
  it("forwards the raw stored token by reference and only the original upstream headers", async () => {
    const token = { raw: true }; h.platform.mockReturnValue({ gateway: "https://ia.invalid", token }); const { req, res } = fixture(); await tryIaHttpProxy(req, res);
    const opts = h.fetch.mock.calls[0][1]; expect(opts.headers.token).toBe(token); expect(Object.keys(opts.headers)).toEqual(["token"]); expect(opts).not.toHaveProperty("body");
  });
  it("retains the empty-token fallback without introducing another gate", async () => {
    h.platform.mockReturnValue({ gateway: "https://ia.invalid", token: 0 }); const { req, res } = fixture(); await tryIaHttpProxy(req, res); expect(h.fetch.mock.calls[0][1].headers.token).toBe("");
  });
  it("reads and forwards POST bytes unchanged with the original JSON content type", async () => {
    const { req, res } = fixture("/api/game/list", "POST"), pending = tryIaHttpProxy(req, res); req.emit("data", Buffer.from([0, 255])); req.emit("data", Buffer.from("中文")); req.emit("end"); await pending;
    const opts = h.fetch.mock.calls[0][1]; expect(opts.headers).toEqual({ token: "synthetic-token", "Content-Type": "application/json" }); expect(opts.body).toEqual(Buffer.concat([Buffer.from([0, 255]), Buffer.from("中文")])); expect(req.destroy).not.toHaveBeenCalled();
  });
  it("retains an empty POST body as an empty Buffer", async () => {
    const { req, res } = fixture("/api/game/list", "POST"), pending = tryIaHttpProxy(req, res); req.emit("end"); await pending; expect(h.fetch.mock.calls[0][1].body).toEqual(Buffer.alloc(0));
  });
  it("does not read or forward bodies for methods other than exact uppercase POST", async () => {
    for (const method of ["GET", "HEAD", "PUT", "post", undefined]) { const { req, res } = fixture(); req.method = method; await tryIaHttpProxy(req, res); expect(req.listenerCount("data")).toBe(0); expect(h.fetch.mock.calls.at(-1)[1]).toEqual({ method, headers: { token: "synthetic-token" } }); }
  });
  it("accepts the exact one-million-byte body limit", async () => {
    const { req, res } = fixture("/api/game/list", "POST"), pending = tryIaHttpProxy(req, res); req.emit("data", Buffer.alloc(1000000, 7)); req.emit("end"); await pending;
    expect(h.fetch.mock.calls[0][1].body.length).toBe(1000000); expect(req.destroy).not.toHaveBeenCalled();
  });
  it("rejects and destroys oversized bodies before the upstream catch scope", async () => {
    const { req, res } = fixture("/api/game/list", "POST"), pending = tryIaHttpProxy(req, res), assertion = expect(pending).rejects.toThrow("body too large"); req.emit("data", Buffer.alloc(1000000)); req.emit("data", Buffer.alloc(1)); req.emit("end"); await assertion;
    expect(req.destroy).toHaveBeenCalledTimes(1); expect(h.fetch).not.toHaveBeenCalled(); expect(res.writeHead).not.toHaveBeenCalled();
  });
  it("propagates original request-stream errors without writing a proxy response", async () => {
    const failure = new Error("stream"), { req, res } = fixture("/api/game/list", "POST"), pending = tryIaHttpProxy(req, res), assertion = expect(pending).rejects.toBe(failure); req.emit("error", failure); await assertion;
    expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("preserves upstream status, content type and binary response bytes", async () => {
    const { req, res } = fixture(); expect(await tryIaHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[206, { "Content-Type": "application/octet-stream" }]]); expect(res.end.mock.calls).toEqual([[Buffer.from([0, 255, 65])]]);
  });
  it("keeps non-success statuses and the missing-content-type fallback", async () => {
    h.fetch.mockResolvedValue({ status: 403, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) }); const { req, res } = fixture(); await tryIaHttpProxy(req, res);
    expect(res.writeHead.mock.calls).toEqual([[403, { "Content-Type": "application/json; charset=utf-8" }]]); expect(res.end.mock.calls[0][0]).toEqual(Buffer.alloc(0));
  });
  it("returns the original 502 response for fetch errors", async () => {
    h.fetch.mockRejectedValue(new Error("upstream failed")); const { req, res } = fixture(); expect(await tryIaHttpProxy(req, res)).toBe(true);
    expect(res.writeHead.mock.calls).toEqual([[502, { "Content-Type": "application/json; charset=utf-8" }]]); expect(payload(res)).toEqual({ error: "upstream failed" });
  });
  it("retains the fallback message and raw truthy error messages", async () => {
    for (const [error, expected] of [[{}, "IA proxy failed"], [{ message: 0 }, "IA proxy failed"], [{ message: { raw: true } }, { raw: true }]]) { h.fetch.mockRejectedValueOnce(error); const { req, res } = fixture(); await tryIaHttpProxy(req, res); expect(payload(res)).toEqual({ error: expected }); }
  });
  it("keeps null-error behavior after the 502 headers have been written", async () => {
    h.fetch.mockRejectedValue(null); const { req, res } = fixture(); await expect(tryIaHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(res.writeHead.mock.calls[0][0]).toBe(502); expect(res.end).not.toHaveBeenCalled();
  });
  it("catches upstream body-reading failures within the original catch scope", async () => {
    h.fetch.mockResolvedValue({ arrayBuffer: async () => { throw new Error("body read"); } }); const { req, res } = fixture(); await tryIaHttpProxy(req, res); expect(payload(res)).toEqual({ error: "body read" });
  });
  it("lets platform and gateway conversion errors propagate before fetch", async () => {
    const failure = new Error("configuration"), first = fixture(); h.platform.mockImplementationOnce(() => { throw failure; }); await expect(tryIaHttpProxy(first.req, first.res)).rejects.toBe(failure);
    h.platform.mockReturnValueOnce({ gateway: { toString() { throw failure; } } }); const second = fixture(); await expect(tryIaHttpProxy(second.req, second.res)).rejects.toBe(failure); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("preserves the original missing-request-URL failure", async () => {
    const { req, res } = fixture(); req.url = undefined; await expect(tryIaHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(h.platform).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
});
