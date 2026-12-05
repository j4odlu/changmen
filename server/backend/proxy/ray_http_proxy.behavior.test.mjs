import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ platform: vi.fn(), a8: vi.fn(), headers: vi.fn(), load: vi.fn(), fetch: vi.fn() }));
vi.mock("../core/esport-api/store.js", () => ({ default: { getPlatform: h.platform } }));
vi.mock("../core/shared/adapter_paths.js", () => ({ requirePlatform: h.load.mockImplementation((id, kind, file) => file === "session.js" ? { rayHeaders: h.headers } : { getRayA8CollectCredentials: h.a8 }) }));
const { resolveRayCredentials, tryRayHttpProxy } = await import("./ray_http_proxy.js");
const url = (path, query) => "/esport/ray/proxy?path=" + encodeURIComponent(path) + (query === undefined ? "" : "&query=" + encodeURIComponent(query));
function fixture(path = "match", method = "GET", query) {
  return { req: { url: url(path, query), method, headers: { cookie: "synthetic-cookie", authorization: "synthetic-user" } }, res: { writeHead: vi.fn(), end: vi.fn() } };
}
const payload = res => JSON.parse(res.end.mock.calls[0][0]);
beforeEach(() => {
  for (const key of ["RAY_GATEWAY", "RAY_TOKEN", "RAY_WS_TOKEN", "RAY_ORIGIN"]) vi.stubEnv(key, undefined);
  h.platform.mockReset().mockReturnValue({ gateway: "https://ray.invalid///", token: "synthetic-token" });
  h.a8.mockReset().mockReturnValue({}); h.headers.mockReset().mockReturnValue({ Authorization: "synthetic-header" });
  h.fetch.mockReset().mockResolvedValue({ status: 206, headers: { get: () => "application/octet-stream" }, arrayBuffer: async () => Uint8Array.from([0, 255, 65]).buffer }); vi.stubGlobal("fetch", h.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("RAY esports HTTP proxy compatibility", () => {
  it("loads the same two RAY modules once and in the same order", () => {
    expect(h.load.mock.calls).toEqual([["RAY", "node", "session.js"], ["RAY", "node", "collect_credentials.js"]]);
  });
  it("prefers platform credentials and still reads the fallback provider", () => {
    h.a8.mockReturnValue({ gateway: "https://a8.invalid", token: "a8-token" }); vi.stubEnv("RAY_GATEWAY", "https://env.invalid"); vi.stubEnv("RAY_TOKEN", "env-token");
    expect(resolveRayCredentials()).toEqual({ gateway: "https://ray.invalid///", token: "synthetic-token", origin: undefined }); expect(h.platform.mock.calls).toEqual([["RAY"]]); expect(h.a8).toHaveBeenCalledTimes(1);
  });
  it("falls back independently to A8 gateway and token", () => {
    h.platform.mockReturnValue({ gateway: "", token: "platform-token" }); h.a8.mockReturnValue({ gateway: "https://a8.invalid", token: "a8-token" });
    expect(resolveRayCredentials()).toEqual({ gateway: "https://a8.invalid", token: "platform-token", origin: undefined });
    h.platform.mockReturnValue({ gateway: "https://platform.invalid", token: false }); expect(resolveRayCredentials().token).toBe("a8-token");
  });
  it("keeps environment and WebSocket-token fallback order", () => {
    h.platform.mockReturnValue(null); vi.stubEnv("RAY_GATEWAY", "https://env.invalid"); vi.stubEnv("RAY_TOKEN", "env-token"); vi.stubEnv("RAY_WS_TOKEN", "ws-token");
    expect(resolveRayCredentials()).toEqual({ gateway: "https://env.invalid", token: "env-token", origin: undefined }); vi.stubEnv("RAY_TOKEN", ""); expect(resolveRayCredentials().token).toBe("ws-token");
  });
  it("trims only the chosen gateway and token while preserving raw environment origin", () => {
    h.platform.mockReturnValue({ gateway: " https://ray.invalid/ ", token: " token " }); vi.stubEnv("RAY_ORIGIN", " https://origin.invalid/ ");
    expect(resolveRayCredentials()).toEqual({ gateway: "https://ray.invalid/", token: "token", origin: " https://origin.invalid/ " });
  });
  it("does not retry fallback sources after a selected whitespace-only value becomes empty", () => {
    h.platform.mockReturnValue({ gateway: " ", token: " " }); h.a8.mockReturnValue({ gateway: "https://a8.invalid", token: "a8-token" }); expect(resolveRayCredentials()).toEqual({ gateway: "", token: "", origin: undefined });
  });
  it("converts truthy raw credential values using the original String behavior", () => {
    h.platform.mockReturnValue({ gateway: 42, token: { toString: () => " raw-token " } }); expect(resolveRayCredentials()).toEqual({ gateway: "42", token: "raw-token", origin: undefined });
  });
  it("leaves unrelated routes untouched before accessing credentials", async () => {
    const { req, res } = fixture(); req.url = "/other"; expect(await tryRayHttpProxy(req, res)).toBe(false); expect(h.platform).not.toHaveBeenCalled(); expect(h.a8).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("requires exact case-sensitive pathname matching", async () => {
    for (const route of ["/esport/ray/proxy/", "/esport/RAY/proxy", "/esport/ray/proxy-other"]) { const { req, res } = fixture(); req.url = route; expect(await tryRayHttpProxy(req, res)).toBe(false); }
  });
  it("rejects all methods except uppercase GET before validating the path", async () => {
    for (const method of [undefined, "POST", "get", "HEAD", "PUT"]) { const { req, res } = fixture(""); req.method = method; expect(await tryRayHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[405, { "Content-Type": "application/json; charset=utf-8" }]]); expect(payload(res)).toEqual({ error: "method not allowed" }); }
    expect(h.platform).not.toHaveBeenCalled(); expect(h.a8).not.toHaveBeenCalled();
  });
  it("removes one leading slash and accepts only match or odds", async () => {
    for (const path of ["match", "/match", "odds", "/odds"]) { const { req, res } = fixture(path); await tryRayHttpProxy(req, res); expect(h.fetch.mock.calls.at(-1)[0]).toBe("https://ray.invalid/v2/" + path.replace(/^\//, "")); }
  });
  it("retains path validation before credential access", async () => {
    for (const path of ["", "//match", "Match", "match/", "v2/match", "match?x=1", "other"]) { const { req, res } = fixture(path); await tryRayHttpProxy(req, res); expect(res.writeHead.mock.calls[0][0]).toBe(400); expect(payload(res)).toEqual({ error: "invalid RAY api path" }); }
    expect(h.platform).not.toHaveBeenCalled(); expect(h.a8).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("keeps the original missing-configuration response and hint", async () => {
    for (const row of [null, {}, { gateway: "https://ray.invalid" }, { token: "token" }]) { h.platform.mockReturnValueOnce(row); const { req, res } = fixture(); await tryRayHttpProxy(req, res); expect(res.writeHead.mock.calls[0][0]).toBe(503); expect(payload(res)).toEqual({ error: "RAY not configured", hint: "Set RAY_TOKEN, platforms.json RAY token, or add a RAY account in ACCOUNT" }); }
    expect(h.headers).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("reads current credentials on every request", async () => {
    const first = fixture(); await tryRayHttpProxy(first.req, first.res); h.platform.mockReturnValue({ gateway: "https://new.invalid/v2/", token: " new-token " }); const second = fixture(); await tryRayHttpProxy(second.req, second.res);
    expect(h.platform.mock.calls).toEqual([["RAY"], ["RAY"]]); expect(h.a8).toHaveBeenCalledTimes(2); expect(h.fetch.mock.calls[1][0]).toBe("https://new.invalid/v2/match"); expect(h.headers.mock.calls[1]).toEqual(["new-token", undefined]);
  });
  it("uses the existing v2 helper without duplicating a gateway suffix", async () => {
    for (const gateway of ["https://ray.invalid", "https://ray.invalid///", "https://ray.invalid/v2", "https://ray.invalid/v2///"]) { h.platform.mockReturnValueOnce({ gateway, token: "token" }); const { req, res } = fixture("odds"); await tryRayHttpProxy(req, res); expect(h.fetch.mock.calls.at(-1)[0]).toBe("https://ray.invalid/v2/odds"); }
  });
  it("appends the raw query and uses only the first path and query parameters", async () => {
    const { req, res } = fixture("match", "GET", "match_type=2&page=1+a%20b"); req.url += "&path=odds&query=ignored"; await tryRayHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe("https://ray.invalid/v2/match?match_type=2&page=1+a%20b");
  });
  it("passes normalized token and raw origin to the original header builder", async () => {
    const headers = { Authorization: "custom" }; vi.stubEnv("RAY_ORIGIN", " https://origin.invalid/ "); h.headers.mockReturnValue(headers); const { req, res } = fixture(); await tryRayHttpProxy(req, res);
    expect(h.headers.mock.calls).toEqual([["synthetic-token", " https://origin.invalid/ "]]); expect(h.fetch.mock.calls[0][1]).toEqual({ method: "GET", headers }); expect(h.fetch.mock.calls[0][1].headers).toBe(headers);
  });
  it("forwards status, content type and complete binary bytes", async () => {
    const { req, res } = fixture(); expect(await tryRayHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[206, { "Content-Type": "application/octet-stream" }]]); expect(res.end.mock.calls).toEqual([[Buffer.from([0, 255, 65])]]);
  });
  it("retains non-success upstream status and empty content-type fallback", async () => {
    h.fetch.mockResolvedValue({ status: 403, headers: { get: () => "" }, arrayBuffer: async () => new ArrayBuffer(0) }); const { req, res } = fixture(); await tryRayHttpProxy(req, res); expect(res.writeHead.mock.calls).toEqual([[403, { "Content-Type": "application/json; charset=utf-8" }]]); expect(res.end.mock.calls[0][0]).toEqual(Buffer.alloc(0));
  });
  it("retains the original upstream-error response", async () => {
    h.fetch.mockRejectedValue(new Error("upstream failed")); const { req, res } = fixture(); expect(await tryRayHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(502); expect(payload(res)).toEqual({ error: "upstream failed" });
  });
  it("preserves fallback and truthy non-string error messages", async () => {
    for (const [error, expected] of [[{}, "RAY proxy failed"], [{ message: 0 }, "RAY proxy failed"], [{ message: { raw: true } }, { raw: true }]]) { h.fetch.mockRejectedValueOnce(error); const { req, res } = fixture(); await tryRayHttpProxy(req, res); expect(payload(res)).toEqual({ error: expected }); }
  });
  it("preserves null-error failure after the 502 headers are written", async () => {
    h.fetch.mockRejectedValue(null); const { req, res } = fixture(); await expect(tryRayHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(res.writeHead.mock.calls[0][0]).toBe(502); expect(res.end).not.toHaveBeenCalled();
  });
  it("catches header-builder and body-read errors within the original catch scope", async () => {
    h.headers.mockImplementationOnce(() => { throw new Error("headers failed"); }); const first = fixture(); await tryRayHttpProxy(first.req, first.res); expect(payload(first.res)).toEqual({ error: "headers failed" });
    h.fetch.mockResolvedValueOnce({ arrayBuffer: async () => { throw new Error("body failed"); } }); const second = fixture(); await tryRayHttpProxy(second.req, second.res); expect(payload(second.res)).toEqual({ error: "body failed" });
  });
  it("propagates platform and fallback-provider failures outside the catch scope", async () => {
    const failure = new Error("credentials"); h.platform.mockImplementationOnce(() => { throw failure; }); const first = fixture(); await expect(tryRayHttpProxy(first.req, first.res)).rejects.toBe(failure);
    h.a8.mockImplementationOnce(() => { throw failure; }); const second = fixture(); await expect(tryRayHttpProxy(second.req, second.res)).rejects.toBe(failure); expect(h.fetch).not.toHaveBeenCalled(); expect(second.res.end).not.toHaveBeenCalled();
  });
  it("propagates credential conversion errors without writing a proxy error", async () => {
    const failure = new Error("conversion"); h.platform.mockReturnValue({ gateway: { toString() { throw failure; } }, token: "token" }); const { req, res } = fixture(); await expect(tryRayHttpProxy(req, res)).rejects.toBe(failure); expect(h.fetch).not.toHaveBeenCalled(); expect(res.writeHead).not.toHaveBeenCalled();
  });
  it("preserves the missing-request-URL failure", async () => {
    const { req, res } = fixture(); req.url = undefined; await expect(tryRayHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(h.platform).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
});
