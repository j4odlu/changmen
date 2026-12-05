import assert from "node:assert/strict";
import path from "node:path";
import { beforeEach, afterEach, it, vi } from "vitest";
import { createUiServerState } from "./helpers/ui_server_fixture.mjs";
const state = vi.hoisted(() => ({ h: null }));
vi.mock("node:module", async original => ({ ...await original(), createRequire: () => { state.h.enter("createRequire"); return state.h.require; } }));
vi.mock("express", () => { const express = () => state.h.express(); express.json = () => { state.h.enter("jsonParser"); return state.h.parser; }; express.static = root => state.h.static(root); return { default: express }; });
vi.mock("@changmen/db", () => ({ initDatabaseUrl: () => state.h.init(), isMatcherStoreReady: () => state.h.ready() }));
vi.mock("../lib/config.ts", () => ({ MATCHER_UI_PORT: 4567, isMatcherSkipAuthEnabled: () => { state.h.enter("skip"); return state.h.state.skip; } }));
vi.mock("../lib/env.ts", () => ({}));
vi.mock("../ui/api_routes.ts", () => ({ registerMatcherApiRoutes: app => state.h.enter("routes", app) }));
vi.mock("../ui/matcher_auth.ts", () => ({ createMatcherAuthMiddleware: () => { state.h.enter("auth"); return state.h.auth; } }));
beforeEach(() => { vi.resetModules(); state.h = createUiServerState(); for (const name of ["log", "warn", "error"]) vi.spyOn(console, name).mockImplementation((...args) => state.h.enter("console:" + name, ...args)); vi.spyOn(process, "exit").mockImplementation(code => state.h.exit(code)); });
afterEach(() => vi.restoreAllMocks());
const load = () => import("../ui/server.ts");
it("awaits database initialization before readiness checks or middleware assembly", async () => {
  const release = state.h.holdInit(); const pending = load();
  await vi.waitFor(() => assert(state.h.trace.some(row => row[0] === "init")));
  assert.deepEqual(state.h.trace.map(row => row[0]), ["createRequire", "init"]); release(); await pending;
  assert(state.h.trace.some(row => row[0] === "listen"));
});
it("propagates initialization failure without opening a listener", async () => {
  state.h.state.failAt = "init"; await assert.rejects(load(), error => error === state.h.marker); assert.equal(state.h.apps.length, 0);
});
it("keeps JSON then shared auth before API and static middleware", async () => {
  await load(); assert.equal(state.h.handlers[0][0], state.h.parser); assert.equal(state.h.handlers[1][0], state.h.auth);
  const names = state.h.trace.map(row => row[0]); assert(names.indexOf("auth") < names.indexOf("routes")); assert(names.indexOf("routes") < names.indexOf("static"));
  assert.deepEqual(state.h.handlers.slice(2, 4).map(args => args[0]), ["/assets/venue", "/assets/games"]);
});
it("retains venue, game and UI public directory resolution", async () => {
  await load(); const roots = state.h.trace.filter(row => row[0] === "static").map(row => row[1]);
  assert(roots[0].endsWith(path.join("client", "web", "public", "assets", "venue"))); assert(roots[1].endsWith(path.join("assets", "games"))); assert(roots[2].endsWith(path.join("matcher", "ui", "public")));
});
it("keeps UI serving and auth when the database is unavailable but omits API routes", async () => {
  state.h.state.ready = false; await load(); assert(!state.h.trace.some(row => row[0] === "routes")); assert(state.h.trace.some(row => row[0] === "listen")); assert.equal(state.h.handlers[1][0], state.h.auth);
  assert.equal(state.h.trace.filter(row => row[0] === "console:warn").length, 1);
});
it("reads readiness twice and preserves the second API registration decision", async () => {
  state.h.state.readiness = [false, true]; await load(); assert(state.h.trace.some(row => row[0] === "routes")); assert.equal(state.h.trace.filter(row => row[0] === "ready").length, 2);
});
it("keeps dependency failure diagnostics and exit before Express assembly", async () => {
  state.h.state.failAt = "resolve"; await assert.rejects(load(), error => error === state.h.exitMarker);
  assert.equal(state.h.trace.find(row => row[0] === "exit")[1], 1); assert.equal(state.h.apps.length, 0); assert.equal(state.h.trace.filter(row => row[0] === "console:error").length, 2);
});
it("emits listener logs and explicit skip warning only when the callback runs", async () => {
  state.h.state.skip = true; await load(); assert(!state.h.trace.some(row => row[0] === "skip")); state.h.listener();
  assert.equal(state.h.trace.filter(row => row[0] === "console:log").length, 2); assert.equal(state.h.trace.filter(row => row[0] === "console:warn").length, 1);
});
it("retains the 500 error envelope and repeated message getter reads", async () => {
  await load(); let reads = 0; const error = { get message() { reads++; return "fixture"; } }; const handler = state.h.handlers.at(-1)[0];
  handler(error, {}, state.h.response(), () => assert.fail("next must not be called"));
  assert.equal(reads, 2); assert.deepEqual(state.h.trace.find(row => row[0] === "response")[1], { ok: false, error: "fixture" });
});
it("logs errors after headers are sent without writing another response", async () => {
  state.h.state.headersSent = true; await load(); state.h.handlers.at(-1)[0]({ message: "fixture" }, {}, state.h.response(), () => {});
  assert(!state.h.trace.some(row => row[0] === "response")); assert(!state.h.trace.some(row => row[0] === "status"));
});
it("preserves the original null-error failure before checking response headers", async () => {
  await load(); assert.throws(() => state.h.handlers.at(-1)[0](null, {}, state.h.response(), () => {}), TypeError);
  assert(!state.h.trace.some(row => row[0] === "headersSent"));
});
it("propagates listener setup failure after registering the middleware stack", async () => {
  state.h.state.failAt = "listen"; await assert.rejects(load(), error => error === state.h.marker); assert.equal(state.h.handlers.length, 6);
});
