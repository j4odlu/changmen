import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { beforeEach, afterEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ query: vi.fn(), tx: vi.fn(), release: vi.fn(), connect: vi.fn(), pool: null }));
vi.mock("./rds/common.js", () => ({ getPgPool: () => h.pool }));
const secret = "synthetic-local-login-migration-only", userId = "11111111-1111-4111-8111-111111111111", at = 1_800_000_000_000;
async function load() {
  vi.stubEnv("JWT_SECRET", secret);
  if (process.env.CHANGMEN_TS_AUTH_ORIGINAL !== "1") return import("./rds/auth_store.js");
  const source = fs.readFileSync(new URL("../output/ts-rds-auth-store-20261205/preimage/rds/rds/auth_store.js", import.meta.url), "utf8");
  const dependencies = {
    "node:crypto": await import("node:crypto"),
    "@changmen/storage/auth_mode": await import("@changmen/storage/auth_mode"),
    "./client_certificate_store.js": await import("./rds/client_certificate_store.js"),
    "../resolve_database_url.js": await import("./resolve_database_url.js"),
    "./common.js": { getPgPool: () => h.pool },
    "./jwt.js": await import("./rds/jwt.js"),
    "./auth_session_store.js": await import("./rds/auth_session_store.js"),
  };
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS } }).outputText, exports = {};
  new Function("exports", "require", "Date", "Buffer", "process", "console", compiled)(exports, id => { if (!(id in dependencies)) throw Error(`Unexpected dependency ${id}`); return dependencies[id]; }, Date, Buffer, process, console);
  return exports;
}
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); vi.stubEnv("AUTH_MODE", "cookie"); vi.stubEnv("CLIENT_CERT_REGISTRY_ENABLED", "0"); vi.spyOn(Date, "now").mockReturnValue(at); h.query.mockReset().mockResolvedValue({ rows: [], rowCount: 1 }); h.tx.mockReset().mockResolvedValue({ rows: [], rowCount: 1 }); h.connect.mockReset().mockResolvedValue({ query: h.tx, release: h.release }); h.pool = { query: h.query, connect: h.connect }; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it("retains best-effort audit and its field sanitization", async () => {
  const api = await load(); assert.equal(await api.recordAuthAudit({ userId, userName: " user ", sessionId: "1234567890", certCn: " cert ", eventType: "LOGIN" }), true);
  const [sql, args] = h.query.mock.calls[0]; assert.match(sql, /INSERT INTO auth_session_audit/); assert.deepEqual(args.slice(0, 6), [userId, "user", "LOGIN", "", "", "12345678"]);
  h.query.mockRejectedValue(Error("audit offline")); vi.spyOn(console, "warn").mockImplementation(() => {}); assert.equal(await api.recordAuthAudit({ userId: "bad" }), false);
});
it("keeps legacy password entry disabled by the unified Cookie policy", async () => {
  const api = await load(); assert.deepEqual(await api.authSignIn("user", "synthetic"), { error: "legacy_disabled" }); assert.equal(h.query.mock.calls.length, 0);
});
it("preserves missing pool and bad password outcomes", async () => {
  const api = await load(); h.pool = null; assert.deepEqual(await api.authSignIn("user", "synthetic", {}, { browserSession: true }), { error: "db", message: "auth database unavailable" });
  h.pool = { query: h.query, connect: h.connect }; assert.equal(await api.authSignIn("user", "synthetic", {}, { browserSession: true }), null); assert.equal(h.connect.mock.calls.length, 0);
});
it("keeps lock-time password recheck before profile writes", async () => {
  const api = await load(); h.query.mockResolvedValue({ rows: [{ id: userId, user_name: "user", password_hash: "$2a$12$synthetic" }] });
  assert.equal(await api.authSignIn("user", "synthetic", {}, { browserSession: true }), null); assert.equal(h.tx.mock.calls[0][0], "BEGIN"); assert.match(h.tx.mock.calls[1][0], /FOR UPDATE/); assert.equal(h.tx.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.tx.mock.calls.some(c => c[0].startsWith("INSERT")), false); assert.equal(h.release.mock.calls.length, 1);
});
it("keeps profile validation inside the login transaction", async () => {
  const api = await load(), marker = Error("validation denied"), row = { id: userId, user_name: "user", password_hash: "$2a$12$synthetic" };
  h.query.mockResolvedValue({ rows: [row] }); h.tx.mockImplementation(async sql => ({ rows: sql.includes("FROM users") ? [row] : sql.includes("SELECT user_name FROM profiles") ? [{ user_name: "user" }] : [], rowCount: 1 })); vi.spyOn(console, "warn").mockImplementation(() => {});
  const result = await api.authSignIn("user", "synthetic", {}, { browserSession: true, validateProfile: () => { throw marker; } }); assert.equal(result.error, "db"); assert.equal(result.message, marker.message); assert.equal(h.tx.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.tx.mock.calls.some(c => c[0].includes("INSERT INTO auth_sessions")), false);
});
it("rolls back a stale Cookie logout before revoking any credentials", async () => {
  const api = await load(); h.tx.mockResolvedValue({ rows: [], rowCount: 0 }); assert.deepEqual(await api.authSignOutBrowserSession({ id: "browser", userId, jwtSessionId: "old" }), { conflict: true }); assert.equal(h.tx.mock.calls.length, 3); assert.equal(h.tx.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.release.mock.calls.length, 1);
});
it("preserves logout update order and exact user/login epoch scope", async () => {
  const api = await load(); assert.deepEqual(await api.authSignOutBrowserSession({ id: "browser", userId, jwtSessionId: "epoch" }), { ok: true }); const calls = h.tx.mock.calls;
  assert.equal(calls[0][0], "BEGIN"); assert.match(calls[1][0], /UPDATE users/); assert.match(calls[2][0], /UPDATE auth_sessions/); assert.match(calls[3][0], /UPDATE auth_refresh_tokens/); assert.equal(calls[4][0], "COMMIT"); assert.deepEqual(calls[2][1], ["browser", userId, "epoch", at]);
});
it("keeps logout session-race failures temporary with a rollback", async () => {
  const api = await load(); h.tx.mockResolvedValueOnce({ rows: [], rowCount: 1 }).mockResolvedValueOnce({ rows: [], rowCount: 1 }).mockResolvedValueOnce({ rows: [], rowCount: 0 }); assert.deepEqual(await api.authSignOutBrowserSession({ id: "browser", userId, jwtSessionId: "epoch" }), { temporary: true }); assert.equal(h.tx.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.release.mock.calls.length, 1);
});
it("retains disabled compatibility entries without additional DB work", async () => {
  const api = await load(); assert.deepEqual(await api.authGetUserStatus("synthetic"), { code: "JWT_DISABLED" }); assert.deepEqual(await api.authRefreshToken("synthetic"), { disabled: true }); assert.deepEqual(await api.authBrowserSession("synthetic"), { disabled: true }); assert.equal(await api.authSignOut("synthetic"), false); assert.equal(h.query.mock.calls.length, 0);
});
it("keeps invalid credential reads free of session queries", async () => {
  const api = await load(); assert.equal(await api.authGetUser("bad"), null); assert.equal(api.authPeekAccessToken("bad"), null); assert.equal(h.query.mock.calls.length, 0);
});
