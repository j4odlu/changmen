import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
import { configureMatcherRuntime } from "../runtime_ports.ts";
import { canAccessMatcherUi, createMatcherAuthMiddleware, getRequestToken, isMatcherAuthBypassed, isMatcherAuthed, resolveMatcherUser } from "../ui/matcher_auth.ts";
beforeEach(() => { vi.stubEnv("MATCHER_SKIP_AUTH", "0"); vi.stubEnv("NODE_ENV", "test"); vi.spyOn(console, "error").mockImplementation(() => {}); configureMatcherRuntime(); });
afterEach(() => { configureMatcherRuntime(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
const response = () => ({ headersSent: false, status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnValue("sent") });
const request = (extra = {}) => ({ headers: {}, path: "/api/test", method: "POST", ...extra });
function install(result = { user: { role: "admin" } }, options = {}) { const auth = { resolveMatcherUser: vi.fn().mockResolvedValue(result), canAccessMatcherUi: vi.fn().mockReturnValue(true), validSessionCsrf: vi.fn().mockReturnValue(true), ...options }; configureMatcherRuntime({ auth }); return auth; }
it("prefers lowercase token, then uppercase token, then Bearer, then legacy cookie", () => {
  assert.equal(getRequestToken({ headers: { token: "lower", Token: "upper", authorization: "Bearer bearer", cookie: "app_token=cookie" } }), "lower");
  assert.equal(getRequestToken({ headers: { token: "", Token: "upper", authorization: "Bearer bearer" } }), "upper");
  assert.equal(getRequestToken({ headers: { authorization: "bEaReR  bearer ", cookie: "app_token=cookie" } }), "bearer");
  assert.equal(getRequestToken({ headers: { cookie: "app_token=hello%20world" } }), "hello world");
});
it("keeps raw token whitespace and does not fall back after an empty Bearer value", () => {
  assert.equal(getRequestToken({ headers: { token: "  " } }), "  "); assert.equal(getRequestToken({ headers: { authorization: "Bearer ", cookie: "app_token=cookie" } }), "");
});
it("retains truthy lowercase authorization precedence over uppercase", () => {
  assert.equal(getRequestToken({ headers: { authorization: 7, Authorization: "Bearer upper", cookie: "app_token=cookie" } }), "cookie");
});
it("parses cookies at the first equals, decodes values and retains the last duplicate", () => {
  assert.equal(getRequestToken({ headers: { cookie: "ignored; app_token=first; app_token=last%3Dvalue%2Bplus" } }), "last=value+plus");
});
it("decodes all cookie values before selecting app_token", () => {
  assert.throws(() => getRequestToken({ headers: { cookie: "app_token=good; unrelated=%ZZ" } }), URIError);
});
it("avoids cookie decoding when a higher-priority token was already found", () => {
  assert.equal(getRequestToken({ headers: { token: "first", cookie: "bad=%ZZ" } }), "first");
});
it("retains repeated token header getter reads", () => {
  let reads = 0; assert.equal(getRequestToken({ headers: { get token() { reads++; return "token"; } } }), "token"); assert.equal(reads, 2);
});
it("allows explicit bypass only for development and test environments", () => {
  vi.stubEnv("MATCHER_SKIP_AUTH", "1"); for (const env of ["production", "", "staging"]) { vi.stubEnv("NODE_ENV", env); assert.equal(isMatcherAuthBypassed(), false); } for (const env of ["development", "test", " TEST "]) { vi.stubEnv("NODE_ENV", env); assert.equal(isMatcherAuthBypassed(), true); }
});
it("bypasses without requiring host ports when the existing development switch permits it", async () => {
  vi.stubEnv("MATCHER_SKIP_AUTH", "1"); assert.deepEqual(await resolveMatcherUser(request()), { user: { userName: "__skip_auth__" }, bypassed: true }); assert.equal(await isMatcherAuthed(request()), true);
});
it("delegates identity resolution with the original request, dependencies and host receiver", async () => {
  const req = request(), deps = {}, result = { user: {}, session: {}, metadata: {} }; const auth = install(result); auth.resolveMatcherUser.mockImplementation(function(r, d) { assert.equal(this, auth); assert.equal(r, req); assert.equal(d, deps); return result; }); assert.equal(await resolveMatcherUser(req, deps), result);
});
it("keeps permission delegation synchronous and preserves the host receiver", () => {
  const user = {}, auth = install(); auth.canAccessMatcherUi.mockImplementation(function(value) { assert.equal(this, auth); assert.equal(value, user); return "permitted"; }); assert.equal(canAccessMatcherUi(user), "permitted");
});
it("refuses an absent host through the existing failure and 500 response", async () => {
  await assert.rejects(resolveMatcherUser(request()), /not configured/); const res = response(), next = vi.fn(); await createMatcherAuthMiddleware()(request(), res, next); assert.equal(res.status.mock.calls[0][0], 500); assert.equal(next.mock.calls.length, 0);
});
it("does not access host or response for non-API paths", async () => {
  const res = response(), next = vi.fn().mockReturnValue("next"); assert.equal(await createMatcherAuthMiddleware()(request({ path: "/assets/icon", url: "/api/test" }), res, next), "next"); assert.equal(res.status.mock.calls.length, 0);
});
it("uses URL pathname only when path is falsy and preserves case-sensitive API matching", async () => {
  const auth = install({ user: null }), res = response(), next = vi.fn(); const middleware = createMatcherAuthMiddleware(); await middleware(request({ path: "", url: "/api?x=1" }), res, next); assert.equal(res.status.mock.calls[0][0], 401); await middleware(request({ path: "/API/test" }), response(), next); assert.equal(next.mock.calls.length, 1); assert.equal(auth.resolveMatcherUser.mock.calls.length, 1);
});
it("gives bypass precedence over temporary, user, permission and CSRF", async () => {
  const auth = install({ bypassed: true, temporary: true, user: null, session: {} }), res = response(), next = vi.fn(); await createMatcherAuthMiddleware()(request(), res, next); assert.equal(next.mock.calls.length, 1); assert.equal(auth.canAccessMatcherUi.mock.calls.length, 0); assert.equal(auth.validSessionCsrf.mock.calls.length, 0);
});
it("gives temporary unavailability precedence over missing user and forbidden roles", async () => {
  const auth = install({ user: null, temporary: true }), res = response(); await createMatcherAuthMiddleware()(request(), res, vi.fn()); assert.deepEqual(res.json.mock.calls[0][0], { ok: false, error: "temporary_unavailable", message: "登录服务暂时不可用，请稍后重试" }); assert.equal(res.status.mock.calls[0][0], 503); assert.equal(auth.canAccessMatcherUi.mock.calls.length, 0);
});
it("uses the existing unauthorized and forbidden responses before CSRF", async () => {
  let auth = install({ user: null }), res = response(); await createMatcherAuthMiddleware()(request(), res, vi.fn()); assert.deepEqual(res.json.mock.calls[0][0], { ok: false, error: "unauthorized", login: "/login" }); auth = install({ user: {} }, { canAccessMatcherUi: vi.fn().mockReturnValue(false) }); res = response(); await createMatcherAuthMiddleware()(request(), res, vi.fn()); assert.equal(res.status.mock.calls[0][0], 403); assert.equal(res.json.mock.calls[0][0].error, "forbidden"); assert.equal(auth.validSessionCsrf.mock.calls.length, 0);
});
it("skips CSRF only for exact GET/HEAD methods or an absent session", async () => {
  const auth = install({ user: {}, session: {} }), middleware = createMatcherAuthMiddleware(); for (const method of ["GET", "HEAD"]) await middleware(request({ method }), response(), vi.fn()); assert.equal(auth.validSessionCsrf.mock.calls.length, 0); for (const method of ["POST", "get", "OPTIONS", undefined]) await middleware(request({ method }), response(), vi.fn()); assert.equal(auth.validSessionCsrf.mock.calls.length, 4); auth.resolveMatcherUser.mockResolvedValue({ user: {} }); await middleware(request(), response(), vi.fn()); assert.equal(auth.validSessionCsrf.mock.calls.length, 4);
});
it("passes the original request and session to synchronous CSRF verification", async () => {
  const session = {}, req = request(), auth = install({ user: {}, session }, { validSessionCsrf: vi.fn().mockReturnValue(false) }), res = response(), next = vi.fn(); await createMatcherAuthMiddleware()(req, res, next); assert.deepEqual(auth.validSessionCsrf.mock.calls, [[req, session]]); assert.deepEqual(res.json.mock.calls[0][0], { ok: false, error: "CSRF_INVALID" }); assert.equal(next.mock.calls.length, 0);
});
it("rereads installed host ports after asynchronous identity resolution", async () => {
  let release; install({}, { resolveMatcherUser: () => new Promise(resolve => { release = resolve; }) }); const req = request(), res = response(), next = vi.fn(), pending = createMatcherAuthMiddleware()(req, res, next); const auth = install({ user: {} }, { canAccessMatcherUi: vi.fn().mockReturnValue(false) }); release({ user: {} }); await pending; assert.equal(auth.canAccessMatcherUi.mock.calls.length, 1); assert.equal(res.json.mock.calls[0][0].error, "forbidden");
});
it("does not await promise-valued permission or CSRF host returns", async () => {
  const auth = install({ user: {}, session: {} }, { canAccessMatcherUi: vi.fn().mockReturnValue(Promise.resolve(false)), validSessionCsrf: vi.fn().mockReturnValue(Promise.resolve(false)) }), next = vi.fn(); await createMatcherAuthMiddleware()(request(), response(), next); assert.equal(next.mock.calls.length, 1); assert.equal(auth.validSessionCsrf.mock.calls.length, 1);
});
it("routes a synchronous next failure through existing 500 error handling", async () => {
  install(); const res = response(); await createMatcherAuthMiddleware()(request(), res, () => { throw Error("next failed"); }); assert.equal(res.json.mock.calls[0][0].error, "next failed");
});
it("keeps an asynchronously rejected next result outside the synchronous catch", async () => {
  install(); const res = response(), marker = Error("async next"); await assert.rejects(createMatcherAuthMiddleware()(request(), res, () => Promise.reject(marker)), value => value === marker); assert.equal(res.status.mock.calls.length, 0); assert.equal(console.error.mock.calls.length, 0);
});
it("logs an error without a second write when headers have already been sent", async () => {
  install({}, { resolveMatcherUser: vi.fn().mockRejectedValue(Error("host")) }); const res = response(); res.headersSent = true; await createMatcherAuthMiddleware()(request(), res, vi.fn()); assert.equal(console.error.mock.calls.length, 1); assert.equal(res.status.mock.calls.length, 0);
});
it("preserves the secondary TypeError for a null thrown host error", async () => {
  install({}, { resolveMatcherUser: vi.fn().mockRejectedValue(null) }); const res = response(); await assert.rejects(createMatcherAuthMiddleware()(request(), res, vi.fn()), TypeError); assert.equal(console.error.mock.calls.length, 0);
});
it("keeps repeated message reads across log and response without normalizing errors", async () => {
  let reads = 0; install({}, { resolveMatcherUser: vi.fn().mockRejectedValue({ get message() { return ++reads; } }) }); const res = response(); await createMatcherAuthMiddleware()(request(), res, vi.fn()); assert.equal(reads, 2); assert.equal(console.error.mock.calls[0][1], 1); assert.equal(res.json.mock.calls[0][0].error, 2);
});
it("isMatcherAuthed retains its own bypass/missing-user/permission return behavior", async () => {
  const auth = install({ user: null, temporary: true }); assert.equal(await isMatcherAuthed(request()), false); assert.equal(auth.canAccessMatcherUi.mock.calls.length, 0); auth.resolveMatcherUser.mockResolvedValue({ bypassed: true }); assert.equal(await isMatcherAuthed(request()), true); auth.resolveMatcherUser.mockResolvedValue({ user: {} }); auth.canAccessMatcherUi.mockReturnValue("allowed"); assert.equal(await isMatcherAuthed(request()), "allowed");
});
