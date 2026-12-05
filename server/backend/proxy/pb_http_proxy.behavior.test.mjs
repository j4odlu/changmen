import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ session: vi.fn(), headers: vi.fn(), load: vi.fn(), fetch: vi.fn(), signal: {} }));
vi.mock("../core/shared/adapter_paths.js", () => ({ requirePlatform: h.load.mockReturnValue({ tryLoadSession: h.session, buildAuthHeaders: h.headers }) }));
const { isPbApiUrl, PB_PATH_RE, tryPbHttpProxy } = await import("./pb_http_proxy.js");
const target = "https://pb.invalid/member-service/balance?locale=zh_CN";
function fixture(upstream = target, method = "GET", headers = {}) {
  const req = Object.assign(new EventEmitter(), { url: "/esport/pb/proxy?url=" + encodeURIComponent(upstream), method, headers }); req.destroy = vi.fn();
  return { req, res: { writeHead: vi.fn(), end: vi.fn() } };
}
const payload = res => JSON.parse(res.end.mock.calls[0][0]);
async function withBody(req, res, chunks = []) {
  const pending = tryPbHttpProxy(req, res); for (const chunk of chunks) req.emit("data", chunk); req.emit("end"); return await pending;
}
let timeout;
beforeEach(() => {
  vi.stubEnv("PB_PROXY_TIMEOUT_MS", undefined); timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(h.signal);
  h.session.mockReset().mockReturnValue({ token: "synthetic-session" }); h.headers.mockReset().mockReturnValue({ "x-app-token": "synthetic-auth", "x-custid": "synthetic-id", "v-hucode": "synthetic-code" });
  h.fetch.mockReset().mockResolvedValue({ status: 207, headers: { get: () => "text/plain; charset=utf-8" }, text: async () => "synthetic 中文 response" }); vi.stubGlobal("fetch", h.fetch);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("PB HTTP proxy compatibility", () => {
  it("loads the original session module once at initialization", () => {
    expect(h.load.mock.calls).toEqual([["PB", "node", "session.js"]]);
  });
  it("retains the public case-insensitive non-global path expression", () => {
    expect(PB_PATH_RE.source).toBe("\\/(sports-service|member-service|member-betslip|bet-placement)\\/"); expect(PB_PATH_RE.flags).toBe("i");
  });
  it("retains the original URL pathname validation without adding a host or scheme gate", () => {
    for (const url of [target, "https://other.invalid/SPORTS-SERVICE/list", "ftp://other.invalid/nested/member-betslip/list", "https://pb.invalid/bet-placement/buyV4?x=1"]) expect(isPbApiUrl(url)).toBe(true);
  });
  it("rejects malformed URLs and paths without a complete permitted segment", () => {
    for (const url of [undefined, null, "", "/member-service/balance", "invalid", "https://pb.invalid/member-service", "https://pb.invalid/other?next=/member-service/balance"]) expect(isPbApiUrl(url)).toBe(false);
  });
  it("leaves unrelated routes untouched before session loading", async () => {
    const { req, res } = fixture(); req.url = "/other"; expect(await tryPbHttpProxy(req, res)).toBe(false); expect(h.session).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("requires exact case-sensitive route matching", async () => {
    for (const path of ["/esport/pb/proxy/", "/esport/PB/proxy", "/esport/pb/proxy-other"]) { const { req, res } = fixture(); req.url = path; expect(await tryPbHttpProxy(req, res)).toBe(false); }
  });
  it("retains the invalid-URL 400 response before session access", async () => {
    for (const upstream of ["", "invalid", "https://pb.invalid/other"]) { const { req, res } = fixture(upstream); expect(await tryPbHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[400, { "Content-Type": "application/json; charset=utf-8" }]]); expect(payload(res)).toEqual({ error: "invalid or missing PB api url" }); }
    expect(h.session).not.toHaveBeenCalled(); expect(h.headers).not.toHaveBeenCalled();
  });
  it("retains the missing-session 503 response and exact hint", async () => {
    for (const session of [undefined, null, false, "", 0]) { h.session.mockReturnValueOnce(session); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(res.writeHead.mock.calls[0][0]).toBe(503); expect(payload(res)).toEqual({ error: "PB session not configured", hint: "Set PB_GATEWAY + PB_TOKEN or server/backend storage legacy esport platforms.json PB" }); }
    expect(h.headers).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("retains the invalid-token gate after session loading", async () => {
    for (const headers of [undefined, null, false, "", 0]) { h.headers.mockReturnValueOnce(headers); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(res.writeHead.mock.calls[0][0]).toBe(503); expect(payload(res)).toEqual({ error: "PB token invalid" }); }
    expect(h.fetch).not.toHaveBeenCalled();
  });
  it("loads the current session each time and passes it by reference", async () => {
    const session = { token: "new-session" }; h.session.mockReturnValue(session); const first = fixture(); await tryPbHttpProxy(first.req, first.res); const second = fixture(); await tryPbHttpProxy(second.req, second.res); expect(h.session.mock.calls).toEqual([[], []]); expect(h.headers.mock.calls).toEqual([[session], [session]]); expect(h.headers.mock.calls[0][0]).toBe(session);
  });
  it("forwards the first target query value exactly", async () => {
    const upstream = "https://pb.invalid/member-service/balance?a=1+a%20b#fragment", { req, res } = fixture(upstream); req.url += "&url=" + encodeURIComponent("https://ignored.invalid/member-service/x"); await tryPbHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe(upstream);
  });
  it("copies all session headers without mutating the original object", async () => {
    const headers = { "x-app-token": "session-token", custom: { raw: true } }; h.headers.mockReturnValue(headers); const { req, res } = fixture(); await tryPbHttpProxy(req, res); const out = h.fetch.mock.calls[0][1].headers; expect(out).toEqual(headers); expect(out).not.toBe(headers); expect(out.custom).toBe(headers.custom); expect(headers).toEqual({ "x-app-token": "session-token", custom: { raw: true } });
  });
  it("forwards only truthy content-type, accept and accept-language values with original casing", async () => {
    const headers = { "Content-Type": "application/custom", accept: ["one", "two"], "Accept-Language": "zh", Cookie: "client-cookie", authorization: "client-auth", empty: "" }, { req, res } = fixture(target, "GET", headers); await tryPbHttpProxy(req, res);
    expect(h.fetch.mock.calls[0][1].headers).toEqual({ "x-app-token": "synthetic-auth", "x-custid": "synthetic-id", "v-hucode": "synthetic-code", "Content-Type": "application/custom", accept: ["one", "two"], "Accept-Language": "zh" });
  });
  it("does not let request identity headers override session credentials", async () => {
    const { req, res } = fixture(target, "GET", { "X-App-Token": "client", "x-custid-extra": "client", "V-Hucode": "client", "content-type": "", accept: false }); await tryPbHttpProxy(req, res); expect(h.fetch.mock.calls[0][1].headers).toEqual({ "x-app-token": "synthetic-auth", "x-custid": "synthetic-id", "v-hucode": "synthetic-code" });
  });
  it("does not consume request bodies for exact uppercase GET and HEAD", async () => {
    for (const method of ["GET", "HEAD"]) { const { req, res } = fixture(target, method); await tryPbHttpProxy(req, res); expect(req.listenerCount("data")).toBe(0); expect(h.fetch.mock.calls.at(-1)[1].body).toBeUndefined(); }
  });
  it("preserves binary request bytes for every other method", async () => {
    for (const method of ["POST", "PUT", "DELETE", "get", "head"]) { const { req, res } = fixture(target, method); await withBody(req, res, [Buffer.from([0, 255]), Buffer.from("中文")]); expect(h.fetch.mock.calls.at(-1)[1].method).toBe(method); expect(h.fetch.mock.calls.at(-1)[1].body).toEqual(Buffer.concat([Buffer.from([0, 255]), Buffer.from("中文")])); }
  });
  it("omits an empty buffered request body", async () => {
    const { req, res } = fixture(target, "POST"); await withBody(req, res); expect(h.fetch.mock.calls[0][1].body).toBeUndefined();
  });
  it("keeps the fallback GET method even when an absent method reads a body", async () => {
    const { req, res } = fixture(); req.method = undefined; await withBody(req, res, [Buffer.from("body")]); expect(h.fetch.mock.calls[0][1].method).toBe("GET"); expect(h.fetch.mock.calls[0][1].body).toEqual(Buffer.from("body"));
  });
  it("accepts exactly five million request bytes", async () => {
    const { req, res } = fixture(target, "POST"); await withBody(req, res, [Buffer.alloc(5000000, 7)]); expect(h.fetch.mock.calls[0][1].body.length).toBe(5000000); expect(req.destroy).not.toHaveBeenCalled();
  });
  it("rejects and destroys oversized streams outside the upstream catch scope", async () => {
    const { req, res } = fixture(target, "POST"), pending = tryPbHttpProxy(req, res), assertion = expect(pending).rejects.toThrow("body too large"); req.emit("data", Buffer.alloc(5000000)); req.emit("data", Buffer.from([1])); req.emit("end"); await assertion; expect(req.destroy).toHaveBeenCalledTimes(1); expect(h.fetch).not.toHaveBeenCalled(); expect(res.writeHead).not.toHaveBeenCalled();
  });
  it("propagates the original request-stream error before upstream response handling", async () => {
    const failure = new Error("stream"), { req, res } = fixture(target, "POST"), pending = tryPbHttpProxy(req, res), assertion = expect(pending).rejects.toBe(failure); req.emit("error", failure); await assertion; expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("uses the original default timeout and AbortSignal object", async () => {
    const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(timeout.mock.calls).toEqual([[30000]]); expect(h.fetch.mock.calls[0][1].signal).toBe(h.signal);
  });
  it("keeps Number conversion for configured timeout values", async () => {
    for (const [raw, expected] of [["", 30000], ["0", 0], [" 42 ", 42], ["1e3", 1000], ["invalid", NaN]]) { vi.stubEnv("PB_PROXY_TIMEOUT_MS", raw); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(timeout.mock.calls.at(-1)).toEqual([expected]); }
  });
  it("catches timeout-construction failures before making an upstream call", async () => {
    timeout.mockImplementation(() => { throw new RangeError("timeout range"); }); const { req, res } = fixture(); expect(await tryPbHttpProxy(req, res)).toBe(true); expect(payload(res)).toEqual({ success: false, errorMessage: "timeout range" }); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("preserves upstream status, text and no-store response headers", async () => {
    const { req, res } = fixture(); expect(await tryPbHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[207, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }]]); expect(res.end.mock.calls).toEqual([["synthetic 中文 response"]]);
  });
  it("keeps non-success upstream statuses and the content-type fallback", async () => {
    h.fetch.mockResolvedValue({ status: 403, headers: { get: () => null }, text: async () => "" }); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(res.writeHead.mock.calls).toEqual([[403, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }]]); expect(res.end.mock.calls).toEqual([[""]]);
  });
  it("retains the original fetch-error envelope", async () => {
    h.fetch.mockRejectedValue(new Error("upstream failed")); const { req, res } = fixture(); expect(await tryPbHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[502, { "Content-Type": "application/json; charset=utf-8" }]]); expect(payload(res)).toEqual({ success: false, errorMessage: "upstream failed" });
  });
  it("retains fallback and truthy non-string error messages", async () => {
    for (const [error, expected] of [[{}, "pb proxy failed"], [{ message: 0 }, "pb proxy failed"], [{ message: { raw: true } }, { raw: true }]]) { h.fetch.mockRejectedValueOnce(error); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(payload(res)).toEqual({ success: false, errorMessage: expected }); }
  });
  it("preserves null-error failure after writing 502 headers", async () => {
    h.fetch.mockRejectedValue(null); const { req, res } = fixture(); await expect(tryPbHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(res.writeHead.mock.calls[0][0]).toBe(502); expect(res.end).not.toHaveBeenCalled();
  });
  it("catches upstream text-reading failures", async () => {
    h.fetch.mockResolvedValue({ text: async () => { throw new Error("text failed"); } }); const { req, res } = fixture(); await tryPbHttpProxy(req, res); expect(payload(res)).toEqual({ success: false, errorMessage: "text failed" });
  });
  it("propagates session loading and auth-header errors outside the upstream catch scope", async () => {
    const failure = new Error("session"); h.session.mockImplementationOnce(() => { throw failure; }); const first = fixture(); await expect(tryPbHttpProxy(first.req, first.res)).rejects.toBe(failure); h.headers.mockImplementationOnce(() => { throw failure; }); const second = fixture(); await expect(tryPbHttpProxy(second.req, second.res)).rejects.toBe(failure); expect(h.fetch).not.toHaveBeenCalled(); expect(second.res.end).not.toHaveBeenCalled();
  });
  it("preserves missing-request-URL failure before session access", async () => {
    const { req, res } = fixture(); req.url = undefined; await expect(tryPbHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(h.session).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
});
