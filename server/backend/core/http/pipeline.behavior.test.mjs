import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compose } from "./compose.ts";
import { seedRequestContext, attachContext } from "./context.ts";
import { withTiming } from "./timing.ts";

afterEach(() => vi.restoreAllMocks());
const request = (fields = {}) => ({ headers: {}, url: "/path?query=1", ...fields });
const response = (fields = {}) => Object.assign(new EventEmitter(), { writableEnded: false }, fields);

describe("HTTP composition behavior", () => {
  it("preserves argument references, handler receiver, await order and discarded return values", async () => {
    const req = request(), res = response(), trace = [];
    const run = compose(function (incoming, outgoing, next) {
      expect(this).toBeUndefined(); expect(incoming).toBe(req); expect(outgoing).toBe(res);
      trace.push("outer");
      return next().then(value => { expect(value).toBeUndefined(); trace.push("outer-after"); return 42; });
    }, async () => { trace.push("inner"); await Promise.resolve(); trace.push("inner-after"); return "ignored"; });
    expect(await run(req, res)).toBeUndefined();
    expect(trace).toEqual(["outer", "inner", "inner-after", "outer-after"]);
  });

  it("stops when a middleware does not call next", async () => {
    const later = vi.fn();
    await compose(() => "stop", later)(request(), response());
    expect(later).not.toHaveBeenCalled();
  });

  it("propagates original throw/rejection reasons and supports upstream recovery", async () => {
    const reason = new Error("pipeline failure"), req = request(), res = response();
    for (const task of [() => { throw reason; }, () => Promise.reject(reason), () => ({ then(_resolve, reject) { reject(reason); } })]) {
      await expect(compose(task)(req, res)).rejects.toBe(reason);
      const trace = [];
      await compose(async (_req, _res, next) => { try { await next(); } catch (error) { expect(error).toBe(reason); trace.push("recovered"); } }, task)(req, res);
      expect(trace).toEqual(["recovered"]);
    }
  });

  it("rejects sequential and concurrent duplicate next calls including after the chain ends", async () => {
    for (const middleware of [async (_req, _res, next) => { await next(); await next(); }, async (_req, _res, next) => { await Promise.all([next(), next()]); }]) {
      await expect(compose(middleware)(request(), response())).rejects.toThrow("next() called multiple times");
    }
  });

  it("keeps dispatch indices independent when one composed app handles overlapping requests", async () => {
    let release;
    const held = new Promise(resolve => { release = resolve; }), trace = [];
    const run = compose(async (req, _res, next) => { trace.push(req.id); if (req.id === "one") await held; await next(); }, req => trace.push(req.id + "-done"));
    const first = run(request({ id: "one" }), response());
    try { await run(request({ id: "two" }), response()); expect(trace).toEqual(["one", "two", "two-done"]); }
    finally { release(); }
    await first; expect(trace).toEqual(["one", "two", "two-done", "one-done"]);
    await run(request({ id: "three" }), response());
    expect(trace.slice(-2)).toEqual(["three", "three-done"]);
  });

  it("retains untyped falsy sentinels and native errors for truthy nonfunction middleware", async () => {
    for (const value of [undefined, null, false, 0, ""]) {
      const later = vi.fn(); await compose((_req, _res, next) => next(), value, later)(request(), response());
      expect(later).not.toHaveBeenCalled();
    }
    for (const value of [true, 7, {}]) await expect(compose(value)(request(), response())).rejects.toBeInstanceOf(TypeError);
  });

  it("resolves an empty pipeline without inspecting request or response", async () => {
    const poison = new Proxy({}, { get() { throw new Error("must not inspect"); } });
    expect(await compose()(poison, poison)).toBeUndefined();
  });
});

describe("HTTP context behavior", () => {
  it("trims and truncates string request IDs and generates IDs for other header shapes", () => {
    for (const [header, expected] of [["  request-id  ", "request-id"], ["x".repeat(100), "x".repeat(64)]]) {
      const req = request({ headers: { "x-request-id": header } }); seedRequestContext(req); expect(req.reqId).toBe(expected);
    }
    for (const header of [undefined, "", " ", 7, ["request-id"]]) {
      const req = request({ headers: { "x-request-id": header } }); seedRequestContext(req); expect(req.reqId).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it("preserves existing truthy IDs and non-null paths without reading unused fields", () => {
    const marker = {};
    const req = { reqId: marker, pathname: false, get headers() { throw new Error("unused headers"); }, get url() { throw new Error("unused URL"); } };
    seedRequestContext(req); expect(req.reqId).toBe(marker); expect(req.pathname).toBe(false);
  });

  it("keeps the existing string split semantics for pathname instead of parsing URLs", () => {
    for (const [url, expected] of [[undefined, "/"], ["", "/"], ["/a?b?c", "/a"], ["?only", ""], ["/a#hash", "/a#hash"], ["https://local/a?b", "https://local/a"], [{ toString: () => "/object?x" }, "/object"]]) {
      const req = request({ reqId: "existing", url }); seedRequestContext(req); expect(req.pathname).toBe(expected);
    }
    const req = request({ reqId: "existing", pathname: "" }); seedRequestContext(req); expect(req.pathname).toBe("");
  });

  it("preserves header getter order and partial context writes when URL conversion fails", () => {
    const trace = [], headers = { get "x-request-id"() { trace.push("header"); return " id "; } };
    const reason = new Error("URL conversion");
    const req = request({ headers, url: { toString() { trace.push("url"); throw reason; } } });
    expect(() => seedRequestContext(req)).toThrow(reason); expect(req.reqId).toBe("id");
    expect(trace).toEqual(["header", "header", "url"]);
    expect(Object.hasOwn(req, "pathname")).toBe(false);
  });

  it("seeds context before next, awaits it and propagates its original failure", async () => {
    const reason = new Error("next failure"), req = request({ headers: { "x-request-id": "id" } });
    const next = vi.fn(() => { expect(req.reqId).toBe("id"); expect(req.pathname).toBe("/path"); return Promise.reject(reason); });
    await expect(attachContext(req, response(), next)).rejects.toBe(reason); expect(next).toHaveBeenCalledTimes(1);
    expect(await attachContext(req, response(), () => Promise.resolve(42))).toBeUndefined();
  });
});

describe("HTTP timing behavior", () => {
  it("uses the exact 500ms threshold and logs ended responses without event registration", async () => {
    for (const elapsed of [-1, 499, 500]) {
      const clock = vi.spyOn(Date, "now").mockReturnValue(1_000), warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const res = response({ writableEnded: true }), once = vi.spyOn(res, "once");
      expect(await withTiming(request({ reqId: "id", method: "GET" }), res, async () => { clock.mockReturnValue(1_000 + elapsed); return 42; })).toBeUndefined();
      expect(once).not.toHaveBeenCalled();
      expect(warn.mock.calls).toEqual(elapsed < 500 ? [] : [["[http] slow id GET /path 500ms"]]);
      vi.restoreAllMocks();
    }
  });

  it("waits for finish/close and logs once using request fields at completion", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000), warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const req = request(), res = response();
    await withTiming(req, res, async () => {}); expect(warn).not.toHaveBeenCalled();
    expect(res.eventNames()).toEqual(["finish", "close"]);
    req.reqId = "later"; req.method = "POST"; req.pathname = "/later"; clock.mockReturnValue(1_800);
    res.emit("close"); clock.mockReturnValue(2_000); res.emit("finish");
    expect(warn.mock.calls).toEqual([["[http] slow later POST /later 800ms"]]);
  });

  it("suppresses later logs when the first completion event is below the threshold", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000), warn = vi.spyOn(console, "warn").mockImplementation(() => {}), res = response();
    await withTiming(request(), res, async () => {});
    clock.mockReturnValue(1_100); res.emit("finish"); clock.mockReturnValue(2_000); res.emit("close");
    expect(warn).not.toHaveBeenCalled();
  });

  it("preserves downstream rejection while installing completion observers in finally", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000), warn = vi.spyOn(console, "warn").mockImplementation(() => {}), res = response();
    const reason = new Error("downstream");
    await expect(withTiming(request({ url: "", method: "" }), res, () => Promise.reject(reason))).rejects.toBe(reason);
    clock.mockReturnValue(1_500); res.emit("finish");
    expect(warn.mock.calls).toEqual([["[http] slow - ?  500ms"]]);
  });

  it("preserves listener registration order and finally failures overriding downstream failures", async () => {
    const trace = [], failure = new Error("close listener"), downstream = new Error("downstream");
    const res = { writableEnded: false, once(event) { trace.push(event); if (event === "close") throw failure; return this; } };
    await expect(withTiming(request(), res, () => Promise.reject(downstream))).rejects.toBe(failure);
    expect(trace).toEqual(["finish", "close"]);
  });
});
