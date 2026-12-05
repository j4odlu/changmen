import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ create: vi.fn(), app: vi.fn(), next: null }));
vi.mock("../ui/create_matcher_api_app.ts", () => ({ createMatcherApiApp: () => h.create() }));
beforeEach(() => { h.create.mockReset().mockImplementation(() => h.app); h.app.mockReset().mockImplementation((req, res, next) => { h.next = next; }); h.next = null; });
const load = () => import("../ui/http_bridge.ts");
function response(finishOnEnd = false) {
  const res = new EventEmitter(); res.headersSent = false;
  res.writeHead = vi.fn(() => { res.headersSent = true; }); res.end = vi.fn(() => { if (finishOnEnd) res.emit("finish"); });
  return res;
}
it("declines unrelated and prefix-collision paths without creating the app", async () => {
  const bridge = await load(); for (const url of [undefined, "", "/", "/api", "/matcher", "/matcher/apis", "/matcher/api2", "/x/matcher/api", "/matcher/api%2Fstatus"]) assert.equal(await bridge.tryHandleMatcherApi({ url }, response()), false); assert.equal(h.create.mock.calls.length, 0);
});
it("rewrites only the matcher prefix while retaining path case and complete query", async () => {
  const bridge = await load(); for (const [url, expected] of [["/matcher/api", "/api"], ["/MATCHER/API/Status?a=1?b=2", "/API/Status?a=1?b=2"], ["/matcher/api/?", "/api/?"], ["/matcher/api//x", "/api//x"]]) { const req = { url }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); assert.equal(req.url, expected); res.emit("finish"); assert.equal(await pending, true); assert.equal(req.url, url); }
});
it("forwards the original request and response without changing method or body", async () => {
  const bridge = await load(), body = { a: 1 }, req = { url: "/matcher/api/link", method: "POST", body }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); assert.equal(h.app.mock.calls[0][0], req); assert.equal(h.app.mock.calls[0][1], res); assert.equal(req.body, body); assert.equal(req.method, "POST"); res.emit("finish"); await pending;
});
it("waits for finish rather than app return before resolving and restoring URL", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(); let settled = false; const pending = bridge.tryHandleMatcherApi(req, res).then(value => { settled = true; return value; }); await Promise.resolve(); assert.equal(settled, false); assert.equal(req.url, "/api/status"); res.emit("finish"); assert.equal(await pending, true); assert.equal(req.url, "/matcher/api/status");
});
it("handles close as completion when no finish event occurs", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); res.emit("close"); assert.equal(await pending, true); assert.equal(req.url, "/matcher/api/status");
});
it("restores the saved URL exactly once across duplicate events and callback", async () => {
  const bridge = await load(); let url = "/matcher/api/status", writes = 0; const req = { get url() { return url; }, set url(next) { writes++; url = next; } }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); res.headersSent = true; res.emit("close"); res.emit("finish"); h.next(); res.emit("close"); await pending; assert.equal(writes, 2); assert.equal(url, "/matcher/api/status");
});
it("uses callback fallback 404 and resolves even if end emits no event", async () => {
  const bridge = await load(), req = { url: "/matcher/api/missing" }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); h.next(); assert.equal(await pending, true); assert.deepEqual(res.writeHead.mock.calls, [[404, { "Content-Type": "text/plain; charset=utf-8" }]]); assert.deepEqual(res.end.mock.calls, [["Not found"]]); assert.equal(req.url, "/matcher/api/missing");
});
it("does not write a fallback body when headers are already sent", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); res.headersSent = true; h.next(); await pending; assert.equal(res.end.mock.calls.length, 0); assert.equal(res.writeHead.mock.calls.length, 0);
});
it("retains existing callback error handling as the same 404 fallback", async () => {
  const bridge = await load(), res = response(); const pending = bridge.tryHandleMatcherApi({ url: "/matcher/api/status" }, res); h.next(Error("next")); await pending; assert.equal(res.writeHead.mock.calls[0][0], 404);
});
it("returns a JSON 503 before URL mutation or listener installation when app creation fails", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(); h.create.mockImplementationOnce(() => { throw Error("factory"); }); assert.equal(await bridge.tryHandleMatcherApi(req, res), true); assert.equal(req.url, "/matcher/api/status"); assert.equal(res.listenerCount("finish"), 0); assert.deepEqual(res.writeHead.mock.calls, [[503, { "Content-Type": "application/json; charset=utf-8" }]]); assert.deepEqual(res.end.mock.calls, [[JSON.stringify({ ok: false, error: "factory" })]]);
});
it("preserves a synchronous secondary TypeError after a null factory throw", async () => {
  const bridge = await load(), res = response(); h.create.mockImplementationOnce(() => { throw null; }); assert.throws(() => bridge.tryHandleMatcherApi({ url: "/matcher/api" }, res), TypeError); assert.equal(res.writeHead.mock.calls[0][0], 503); assert.equal(res.end.mock.calls.length, 0);
});
it("propagates synchronous 503 write errors without calling end", async () => {
  const bridge = await load(), res = response(), marker = Error("write"); h.create.mockImplementationOnce(() => { throw Error("factory"); }); res.writeHead.mockImplementationOnce(() => { throw marker; }); assert.throws(() => bridge.tryHandleMatcherApi({ url: "/matcher/api" }, res), value => value === marker); assert.equal(res.end.mock.calls.length, 0);
});
it("rejects app throws while retaining rewritten URL until a later completion event", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(), marker = Error("app"); h.app.mockImplementationOnce(() => { throw marker; }); await assert.rejects(bridge.tryHandleMatcherApi(req, res), value => value === marker); assert.equal(req.url, "/api/status"); res.emit("finish"); assert.equal(req.url, "/matcher/api/status");
});
it("rejects listener registration errors after rewrite with partial listeners retained", async () => {
  const bridge = await load(), req = { url: "/matcher/api/status" }, res = response(), marker = Error("on"); const on = res.on; res.on = function(event, listener) { if (event === "close") throw marker; return on.call(this, event, listener); }; await assert.rejects(bridge.tryHandleMatcherApi(req, res), value => value === marker); assert.equal(req.url, "/api/status"); assert.equal(res.listenerCount("finish"), 1); assert.equal(h.app.mock.calls.length, 0); res.emit("finish"); assert.equal(req.url, "/matcher/api/status");
});
it("handles synchronous finish emitted by end during fallback", async () => {
  const bridge = await load(), req = { url: "/matcher/api/missing" }, res = response(true); const pending = bridge.tryHandleMatcherApi(req, res); h.next(); assert.equal(await pending, true); assert.equal(req.url, "/matcher/api/missing");
});
it("does not remove finish or close listeners after completion", async () => {
  const bridge = await load(), res = response(); const pending = bridge.tryHandleMatcherApi({ url: "/matcher/api" }, res); res.emit("finish"); await pending; assert.equal(res.listenerCount("finish"), 1); assert.equal(res.listenerCount("close"), 1);
});
it("keeps late callback fallback writes after an earlier close event", async () => {
  const bridge = await load(), res = response(); const pending = bridge.tryHandleMatcherApi({ url: "/matcher/api" }, res); res.emit("close"); await pending; h.next(); assert.equal(res.writeHead.mock.calls[0][0], 404);
});
it("does not await a promise returned from the app", async () => {
  const bridge = await load(), res = response(); h.app.mockResolvedValueOnce("app value"); let settled = false; const pending = bridge.tryHandleMatcherApi({ url: "/matcher/api" }, res).then(value => { settled = true; return value; }); await Promise.resolve(); await Promise.resolve(); assert.equal(settled, false); res.emit("finish"); assert.equal(await pending, true);
});
it("keeps two request URL getter reads before rewriting", async () => {
  const bridge = await load(); let reads = 0, url = "/matcher/api/status"; const req = { get url() { reads++; return url; }, set url(value) { url = value; } }, res = response(); const pending = bridge.tryHandleMatcherApi(req, res); assert.equal(reads, 2); res.emit("finish"); await pending;
});
it("preserves synchronous rejection of truthy non-string URLs before app creation", async () => {
  const bridge = await load(); assert.throws(() => bridge.tryHandleMatcherApi({ url: 7 }, response()), TypeError); assert.equal(h.create.mock.calls.length, 0);
});
