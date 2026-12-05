import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ platform: vi.fn(), headers: vi.fn(), load: vi.fn(), fetch: vi.fn() }));
vi.mock("../core/esport-api/store.js", () => ({ default: { getPlatform: h.platform } }));
vi.mock("../core/shared/adapter_paths.js", () => ({ requirePlatform: h.load.mockReturnValue({ obHeaders: h.headers }) }));
const { tryObHttpProxy } = await import("./ob_http_proxy.js");
const url = (path, query) => "/esport/ob/proxy?path=" + encodeURIComponent(path) + (query === undefined ? "" : "&query=" + encodeURIComponent(query));
function fixture(path = "/game/index", method = "GET", query) {
  return { req: { url: url(path, query), method, headers: { cookie: "synthetic-cookie", authorization: "synthetic-user" } }, res: { writeHead: vi.fn(), end: vi.fn() } };
}
const payload = res => JSON.parse(res.end.mock.calls[0][0]);
beforeEach(() => {
  h.platform.mockReset().mockReturnValue({ gateway: "https://ob.invalid///", token: "synthetic-token" });
  h.headers.mockReset().mockReturnValue({ token: "synthetic-header", lang: "cn" });
  h.fetch.mockReset().mockResolvedValue({ status: 206, headers: { get: () => "application/octet-stream" }, arrayBuffer: async () => Uint8Array.from([0, 255, 65]).buffer });
  vi.stubGlobal("fetch", h.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("OB esports HTTP proxy compatibility", () => {
  it("loads the original OB session module once at module initialization", () => {
    expect(h.load.mock.calls).toEqual([["OB", "node", "session.js"]]);
  });
  it("leaves unrelated routes untouched before any platform access", async () => {
    const { req, res } = fixture(); req.url = "/other";
    expect(await tryObHttpProxy(req, res)).toBe(false); expect(h.platform).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
  it("retains exact case-sensitive pathname matching", async () => {
    for (const route of ["/esport/ob/proxy/", "/esport/OB/proxy", "/esport/ob/proxy-other"]) { const { req, res } = fixture(); req.url = route; expect(await tryObHttpProxy(req, res)).toBe(false); }
  });
  it("rejects every method except exact uppercase GET before path or platform validation", async () => {
    for (const method of [undefined, "POST", "get", "HEAD", "PUT", "DELETE"]) { const { req, res } = fixture(""); req.method = method; expect(await tryObHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[405, { "Content-Type": "application/json; charset=utf-8" }]]); expect(payload(res)).toEqual({ error: "method not allowed" }); }
    expect(h.platform).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("normalizes only the leading slash and uses the first path parameter", async () => {
    const { req, res } = fixture("game/index"); req.url += "&path=/ignored"; await tryObHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe("https://ob.invalid/game/index");
  });
  it("retains the original invalid-path response and prefix gate", async () => {
    for (const path of ["", "/game", "/Game/index", "//game/index", "/other"]) { const { req, res } = fixture(path); expect(await tryObHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls[0][0]).toBe(400); expect(payload(res)).toEqual({ error: "invalid OB api path" }); }
    expect(h.platform).not.toHaveBeenCalled(); expect(h.headers).not.toHaveBeenCalled();
  });
  it("requires both a truthy gateway and a truthy token with the same 503 hint", async () => {
    for (const row of [null, {}, { gateway: "", token: "token" }, { gateway: "https://ob.invalid", token: "" }, { gateway: "https://ob.invalid", token: 0 }]) { h.platform.mockReturnValueOnce(row); const { req, res } = fixture(); await tryObHttpProxy(req, res); expect(res.writeHead.mock.calls[0][0]).toBe(503); expect(payload(res)).toEqual({ error: "OB not configured", hint: "Sync OB session via platform_sync or platforms.json" }); }
    expect(h.headers).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("reads current configuration for every request", async () => {
    const first = fixture(); await tryObHttpProxy(first.req, first.res); h.platform.mockReturnValue({ gateway: "https://new.invalid/", token: "new-token" }); const second = fixture(); await tryObHttpProxy(second.req, second.res);
    expect(h.platform.mock.calls).toEqual([["OB"], ["OB"]]); expect(h.fetch.mock.calls[1][0]).toBe("https://new.invalid/game/index"); expect(h.headers.mock.calls[1]).toEqual(["new-token", "cn"]);
  });
  it("passes the raw token and exact language to the session header builder", async () => {
    const token = { raw: true }, headers = { synthetic: "headers" }; h.platform.mockReturnValue({ gateway: "https://ob.invalid", token }); h.headers.mockReturnValue(headers); const { req, res } = fixture(); await tryObHttpProxy(req, res);
    expect(h.headers.mock.calls[0][0]).toBe(token); expect(h.headers.mock.calls[0][1]).toBe("cn"); expect(h.fetch.mock.calls[0][1]).toEqual({ method: "GET", headers }); expect(h.fetch.mock.calls[0][1].headers).toBe(headers);
  });
  it("appends the query verbatim after a question mark", async () => {
    const { req, res } = fixture("/game/index", "GET", "game_id=0&flag=1&day=1+a%20b"); await tryObHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe("https://ob.invalid/game/index?game_id=0&flag=1&day=1+a%20b");
  });
  it("uses an ampersand when the original path already contains a question mark", async () => {
    const { req, res } = fixture("/game/index?first=1", "GET", "second=2"); await tryObHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe("https://ob.invalid/game/index?first=1&second=2");
  });
  it("omits an empty query and uses only the first query parameter", async () => {
    const first = fixture("/game/index", "GET", ""); await tryObHttpProxy(first.req, first.res); expect(h.fetch.mock.calls[0][0]).toBe("https://ob.invalid/game/index");
    const second = fixture("/game/index", "GET", "x=1"); second.req.url += "&query=ignored"; await tryObHttpProxy(second.req, second.res); expect(h.fetch.mock.calls[1][0]).toBe("https://ob.invalid/game/index?x=1");
  });
  it("removes trailing gateway slashes without trimming whitespace", async () => {
    h.platform.mockReturnValue({ gateway: " https://ob.invalid/// ", token: "token" }); const { req, res } = fixture(); await tryObHttpProxy(req, res); expect(h.fetch.mock.calls[0][0]).toBe(" https://ob.invalid/// /game/index");
  });
  it("forwards upstream status, content type and complete binary bytes", async () => {
    const { req, res } = fixture(); expect(await tryObHttpProxy(req, res)).toBe(true); expect(res.writeHead.mock.calls).toEqual([[206, { "Content-Type": "application/octet-stream" }]]); expect(res.end.mock.calls).toEqual([[Buffer.from([0, 255, 65])]]);
  });
  it("retains upstream failures and the missing-content-type fallback", async () => {
    h.fetch.mockResolvedValue({ status: 403, headers: { get: () => null }, arrayBuffer: async () => new ArrayBuffer(0) }); const { req, res } = fixture(); await tryObHttpProxy(req, res); expect(res.writeHead.mock.calls).toEqual([[403, { "Content-Type": "application/json; charset=utf-8" }]]); expect(res.end.mock.calls[0][0]).toEqual(Buffer.alloc(0));
  });
  it("retains the original fetch-error response", async () => {
    h.fetch.mockRejectedValue(new Error("upstream failed")); const { req, res } = fixture(); expect(await tryObHttpProxy(req, res)).toBe(true); expect(payload(res)).toEqual({ error: "upstream failed" }); expect(res.writeHead.mock.calls[0][0]).toBe(502);
  });
  it("keeps the fallback and raw truthy error message", async () => {
    for (const [error, expected] of [[{}, "OB proxy failed"], [{ message: 0 }, "OB proxy failed"], [{ message: { raw: true } }, { raw: true }]]) { h.fetch.mockRejectedValueOnce(error); const { req, res } = fixture(); await tryObHttpProxy(req, res); expect(payload(res)).toEqual({ error: expected }); }
  });
  it("preserves null-error failure after writing the 502 headers", async () => {
    h.fetch.mockRejectedValue(null); const { req, res } = fixture(); await expect(tryObHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(res.writeHead.mock.calls[0][0]).toBe(502); expect(res.end).not.toHaveBeenCalled();
  });
  it("catches session-header errors in the original upstream catch scope", async () => {
    h.headers.mockImplementation(() => { throw new Error("headers failed"); }); const { req, res } = fixture(); await tryObHttpProxy(req, res); expect(payload(res)).toEqual({ error: "headers failed" }); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("catches binary-body and response-header errors", async () => {
    h.fetch.mockResolvedValueOnce({ arrayBuffer: async () => { throw new Error("body failed"); } }); const first = fixture(); await tryObHttpProxy(first.req, first.res); expect(payload(first.res)).toEqual({ error: "body failed" });
    h.fetch.mockResolvedValueOnce({ arrayBuffer: async () => new ArrayBuffer(0), headers: { get() { throw new Error("header failed"); } } }); const second = fixture(); await tryObHttpProxy(second.req, second.res); expect(payload(second.res)).toEqual({ error: "header failed" });
  });
  it("propagates platform and gateway conversion errors outside the catch scope", async () => {
    const failure = new Error("configuration"); h.platform.mockImplementationOnce(() => { throw failure; }); const first = fixture(); await expect(tryObHttpProxy(first.req, first.res)).rejects.toBe(failure);
    h.platform.mockReturnValueOnce({ gateway: { toString() { throw failure; } }, token: "token" }); const second = fixture(); await expect(tryObHttpProxy(second.req, second.res)).rejects.toBe(failure); expect(h.fetch).not.toHaveBeenCalled(); expect(second.res.end).not.toHaveBeenCalled();
  });
  it("preserves missing-URL failure without reading platform configuration", async () => {
    const { req, res } = fixture(); req.url = undefined; await expect(tryObHttpProxy(req, res)).rejects.toBeInstanceOf(TypeError); expect(h.platform).not.toHaveBeenCalled(); expect(res.end).not.toHaveBeenCalled();
  });
});
