import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, apps: [], marker: Error("API app fixture"), ready: vi.fn(), resolve: vi.fn() }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; };
const parser = function parser(req, res, next) { next(); }, auth = function auth(req, res, next) { next(); };
vi.mock("node:module", () => ({ createRequire: () => ({ resolve: (...args) => { call("resolve", ...args); return h.resolve(...args); } }) }));
vi.mock("@changmen/db", () => ({ isMatcherStoreReady: () => { call("ready"); return h.ready(); } }));
vi.mock("../lib/config.ts", () => ({ isMatcherSkipAuthEnabled: () => { call("skip"); return h.state.skip; } }));
vi.mock("../lib/env.ts", () => ({}));
vi.mock("express", () => {
  const express = () => { call("express"); const handlers = [], app = { handlers, use(handler) { call("use:" + (handlers.length + 1), handler); handlers.push(handler); return this; } }; h.apps.push(app); return app; };
  express.json = () => { call("json"); return parser; }; return { default: express };
});
vi.mock("../ui/matcher_auth.ts", () => ({ createMatcherAuthMiddleware: () => { call("auth"); return auth; } }));
vi.mock("../ui/api_routes.ts", () => ({ registerMatcherApiRoutes: app => call("routes", app) }));
beforeEach(() => { vi.resetModules(); h.trace = []; h.state = { skip: false }; h.apps = []; h.ready.mockReset().mockReturnValue(true); h.resolve.mockReset().mockReturnValue("fixture-iconv"); for (const name of ["warn", "error"]) vi.spyOn(console, name).mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());
const load = () => import("../ui/create_matcher_api_app.ts");
const names = () => h.trace.map(row => row[0]);
const response = () => ({ headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn() });
it("checks dependencies, then installs JSON, auth, routes and final error handler in order", async () => {
  const m = await load(), app = m.createMatcherApiApp(); assert.deepEqual(names(), ["resolve", "ready", "skip", "express", "json", "use:1", "auth", "use:2", "ready", "routes", "use:3"]); assert.equal(app.handlers[0], parser); assert.equal(app.handlers[1], auth); assert.equal(app.handlers[2].length, 4); assert.deepEqual(h.resolve.mock.calls, [["iconv-lite/encodings"]]);
});
it("returns the identical cached app without rechecking configuration or dependencies", async () => {
  const m = await load(), first = m.createMatcherApiApp(); h.trace = []; h.state.failAt = "resolve"; assert.equal(m.createMatcherApiApp(), first); assert.deepEqual(names(), []);
});
it("still installs authentication when the database is unavailable", async () => {
  const m = await load(); h.ready.mockReturnValue(false); const app = m.createMatcherApiApp(); assert.equal(app.handlers[1], auth); assert(!names().includes("skip")); assert(!names().includes("routes")); assert.equal(console.warn.mock.calls.length, 1);
});
it("logs the configured bypass warning while keeping the auth middleware installed", async () => {
  const m = await load(); h.state.skip = true; const app = m.createMatcherApiApp(); assert.equal(app.handlers[1], auth); assert.match(console.warn.mock.calls[0][0], /鉴权已跳过/); assert(names().includes("routes"));
});
it("preserves both independent readiness reads when false becomes true", async () => {
  const m = await load(); h.ready.mockReturnValueOnce(false).mockReturnValueOnce(true); m.createMatcherApiApp(); assert(!names().includes("skip")); assert(names().includes("routes"));
});
it("preserves both independent readiness reads when true becomes false", async () => {
  const m = await load(); h.ready.mockReturnValueOnce(true).mockReturnValueOnce(false); m.createMatcherApiApp(); assert(names().includes("skip")); assert(!names().includes("routes"));
});
it("rethrows an iconv resolution failure with existing diagnostics and allows retry", async () => {
  const m = await load(); h.resolve.mockImplementationOnce(() => { throw h.marker; }); assert.throws(m.createMatcherApiApp, value => value === h.marker); assert.equal(console.error.mock.calls.length, 2); assert.deepEqual(names(), ["resolve"]); assert.equal(h.apps.length, 0); m.createMatcherApiApp(); assert.equal(h.resolve.mock.calls.length, 2);
});
it("preserves the secondary message TypeError for a null dependency failure", async () => {
  const m = await load(); h.resolve.mockImplementationOnce(() => { throw null; }); assert.throws(m.createMatcherApiApp, TypeError); assert.equal(console.error.mock.calls.length, 1); assert.equal(h.apps.length, 0);
});
it("does not cache a partially assembled app when route registration throws", async () => {
  const m = await load(); h.state.failAt = "routes"; assert.throws(m.createMatcherApiApp, value => value === h.marker); assert.equal(h.apps[0].handlers.length, 2); h.state.failAt = null; const app = m.createMatcherApiApp(); assert.notEqual(app, h.apps[0]); assert.equal(h.apps.length, 2);
});
it("does not cache the app if final error middleware installation fails", async () => {
  const m = await load(); h.state.failAt = "use:3"; assert.throws(m.createMatcherApiApp, value => value === h.marker); h.state.failAt = null; assert.notEqual(m.createMatcherApiApp(), h.apps[0]); assert.equal(h.apps.length, 2);
});
it("stops assembly at a JSON parser creation failure and retries the whole factory", async () => {
  const m = await load(); h.state.failAt = "json"; assert.throws(m.createMatcherApiApp, value => value === h.marker); assert(!names().includes("auth")); h.state.failAt = null; m.createMatcherApiApp(); assert.equal(h.apps.length, 2);
});
it("retains an installed JSON parser when auth creation fails without caching the app", async () => {
  const m = await load(); h.state.failAt = "auth"; assert.throws(m.createMatcherApiApp, value => value === h.marker); assert.equal(h.apps[0].handlers.length, 1); assert(!names().includes("routes"));
});
it("logs errors and writes the existing 500 JSON payload when headers are unsent", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); assert.equal(handler(h.marker, {}, res, vi.fn()), undefined); assert.deepEqual(res.status.mock.calls, [[500]]); assert.deepEqual(res.json.mock.calls, [[{ ok: false, error: "API app fixture" }]]); assert.deepEqual(console.error.mock.calls, [["[matcher] request error:", "API app fixture"]]);
});
it("logs but does not write or invoke next after headers are sent", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(), next = vi.fn(); res.headersSent = true; handler(h.marker, {}, res, next); assert.equal(console.error.mock.calls.length, 1); assert.equal(res.status.mock.calls.length, 0); assert.equal(next.mock.calls.length, 0);
});
it("preserves null error failure before status writes or logging", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); assert.throws(() => handler(null, {}, res, () => {}), TypeError); assert.equal(console.error.mock.calls.length, 0); assert.equal(res.status.mock.calls.length, 0);
});
it("does not normalize primitive errors or replace a missing message", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); handler("failure", {}, res, () => {}); assert.deepEqual(res.json.mock.calls, [[{ ok: false, error: undefined }]]);
});
it("retains repeated error message getter reads across log and response", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); let reads = 0; handler({ get message() { return ++reads; } }, {}, res, () => {}); assert.equal(reads, 2); assert.equal(console.error.mock.calls[0][1], 1); assert.equal(res.json.mock.calls[0][0].error, 2);
});
it("propagates response write failure after logging and setting status", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); res.json.mockImplementationOnce(() => { throw h.marker; }); assert.throws(() => handler(Error("input"), {}, res, () => {}), value => value === h.marker); assert.equal(res.status.mock.calls.length, 1); assert.equal(console.error.mock.calls.length, 1);
});
it("keeps logger failure before response writes", async () => {
  const m = await load(), handler = m.createMatcherApiApp().handlers[2], res = response(); console.error.mockImplementationOnce(() => { throw h.marker; }); assert.throws(() => handler(Error("input"), {}, res, () => {}), value => value === h.marker); assert.equal(res.status.mock.calls.length, 0);
});
it("does not reevaluate later database readiness on an already cached no-route app", async () => {
  const m = await load(); h.ready.mockReturnValue(false); const app = m.createMatcherApiApp(); h.ready.mockReturnValue(true); h.trace = []; assert.equal(m.createMatcherApiApp(), app); assert.deepEqual(names(), []);
});
