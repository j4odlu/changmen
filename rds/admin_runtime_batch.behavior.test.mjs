import assert from "node:assert/strict";
import crypto from "node:crypto";
import { beforeEach, afterEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ pool: null, query: vi.fn(), ready: vi.fn(), profile: vi.fn() }));
vi.mock("./pg_pool.js", () => ({ getPgPool: () => h.pool, ensurePgPoolReady: h.ready }));
vi.mock("./rds/common.js", () => ({ getPgPool: () => h.pool }));
vi.mock("./rds/profile_store.js", () => ({ insertProfile: h.profile }));
import * as archive from "./archive_stale.js";
import { createDatabaseSchemaObserver } from "./runtime_schema.js";
import * as mode from "./db_script.js";
import * as users from "./rds/admin_users_store.js";
beforeEach(() => { vi.clearAllMocks(); h.query.mockReset().mockResolvedValue({ rows: [], rowCount: 2 }); h.pool = { query: h.query }; h.ready.mockResolvedValue(undefined); h.profile.mockResolvedValue(true); });
afterEach(() => vi.restoreAllMocks());
it("keeps default client archive as a no-op but still requires a pool", async () => {
  const result = await archive.archiveStaleClientMatchRows({ cutoffMs: 123, scope: "all" });
  assert.equal(result.scope, "client"); assert.equal(result.cutoff, 123); assert.equal(h.query.mock.calls.length, 0);
  h.pool = null; await assert.rejects(archive.archiveStaleRows(), /DATABASE_URL/);
});
it("keeps explicit all-scope delete/archive order and ended-row predicate", async () => {
  const result = await archive.archiveStaleRows({ cutoffMs: 123, scope: "all" });
  assert.equal(h.query.mock.calls.length, 4); const sql = h.query.mock.calls.map(c => c[0]);
  assert.match(sql[0], /^DELETE FROM platform_bets/); assert.match(sql[1], /^DELETE FROM live_timers/); assert.match(sql[2], /INSERT INTO platform_matches_history/); assert.match(sql[3], /ended_at IS NOT NULL/);
  assert(h.query.mock.calls.every(c => c[1][0] === 123)); assert.deepEqual(result.rds, { platform_matches: 2, platform_bets: 2, live_timers: 2, client_matches: 2 });
});
it("propagates archive failures without extra cleanup or retries", async () => {
  const marker = Error("synthetic archive failure"); h.query.mockRejectedValue(marker);
  await assert.rejects(archive.archiveStaleRows({ cutoffMs: 1, scope: "all" }), e => e === marker); assert.equal(h.query.mock.calls.length, 1);
});
it("keeps archive cutoff and count formatting", () => {
  assert.equal(archive.getArchiveCutoffMs(3_600_100), 100);
  assert.equal(archive.formatArchiveCounts({ platform_matches: 1, platform_bets: 2, live_timers: 3, client_matches: 4 }), "platform_matches=1 platform_bets=2 live_timers=3 client_matches=4");
});
it("shares schema reads and caches the same object until the exact expiry boundary", async () => {
  let now = 1000, release; h.query.mockImplementation(() => new Promise(resolve => { release = resolve; }));
  const read = createDatabaseSchemaObserver({ pool: () => h.pool, now: () => now }), one = read(), two = read(); assert.equal(h.query.mock.calls.length, 1);
  release({ rows: [{ relname: "synthetic" }] }); const [a, b] = await Promise.all([one, two]); assert.equal(a, b); assert.equal(a.status, "observed");
  now = 60999; assert.equal(await read(), a); assert.equal(h.query.mock.calls.length, 1);
  now = 61000; h.query.mockResolvedValue({ rows: [] }); assert.equal((await read()).status, "observed"); assert.equal(h.query.mock.calls.length, 2);
  assert.equal(h.query.mock.calls[0][0].query_timeout, 1500);
});
it("caches unavailable schema and permits a later retry", async () => {
  let now = 1, reads = 0; const read = createDatabaseSchemaObserver({ pool: () => { reads++; throw Error("synthetic"); }, now: () => now });
  const one = await read(); assert.equal(one.status, "unavailable"); now = 60000; assert.equal(await read(), one); assert.equal(reads, 1); now = 60001; await read(); assert.equal(reads, 2);
});
it("keeps schema fingerprints bound to exact rows and returns unavailable for missing ports", async () => {
  const rows = [{ relname: "x", columns: ["a"] }]; h.query.mockResolvedValue({ rows }); const result = await createDatabaseSchemaObserver({ pool: () => h.pool, now: () => 1 })();
  assert.equal(result.schemaFingerprint, crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex")); assert.equal((await createDatabaseSchemaObserver()()).status, "unavailable");
});
it("retains database mode fallback and legacy-name precedence", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  assert.equal(mode.resolveDbScript({ CHANGMEN_DB_SCRIPT: " RDS ", GAMEBET_DB_SCRIPT: "dual" }), "rds"); assert.equal(warn.mock.calls.length, 0);
  assert.deepEqual(mode.getDbMode({ GAMEBET_DB_SCRIPT: "dual" }), { script: "rds" }); assert.equal(warn.mock.calls.length, 1); assert.equal(mode.describeDbScript("anything"), "读写 RDS（含队伍表）");
});
it("keeps administrator create ordering and profile contents", async () => {
  const calls = []; h.ready.mockImplementation(async () => calls.push("ready")); h.query.mockImplementation(async (sql, params) => { calls.push([sql, params]); return { rows: [] }; }); h.profile.mockImplementation(async (...args) => { calls.push(["profile", ...args]); return true; }); vi.spyOn(crypto, "randomUUID").mockReturnValue("synthetic-id");
  assert.deepEqual(await users.createManagedUser("synthetic-user", "synthetic-password", 123), { id: "synthetic-id", userName: "synthetic-user" });
  assert.equal(calls[0], "ready"); assert.match(calls[1][0], /^SELECT id/); assert.match(calls[2][0], /crypt\(\$3, gen_salt\('bf', 12\)\)/); assert.deepEqual(calls[2][1], ["synthetic-id", "synthetic-user", "synthetic-password", 123]); assert.equal(calls[3][0], "profile"); assert.deepEqual(calls[3][2].accounts, []);
});
it("keeps duplicate-name and failed-profile errors without compensating writes", async () => {
  h.query.mockResolvedValue({ rows: [{ id: "existing" }] }); await assert.rejects(users.createManagedUser("name", "synthetic", 1), e => e.code === "ADMIN_USER_NAME_EXISTS"); assert.equal(h.profile.mock.calls.length, 0);
  h.query.mockReset().mockResolvedValue({ rows: [] }); h.profile.mockResolvedValue(false); await assert.rejects(users.createManagedUser("name", "synthetic", 1), e => e.code === "ADMIN_USER_PROFILE_CREATE_FAILED"); assert.equal(h.query.mock.calls.length, 2);
});
it("keeps required-pool and nullable team-count behaviors distinct", async () => {
  h.pool = null; await assert.rejects(users.countManagedAdministrators(), e => e.code === "ADMIN_USER_STORAGE_UNAVAILABLE"); assert.equal(await users.countManagedTeamMembers("team"), null); assert.equal(h.ready.mock.calls.length, 2);
});
it("preserves raw identity rows, count zero and password update scope", async () => {
  const row = { user_name: 47, is_admin: true }; h.query.mockResolvedValue({ rows: [row] }); assert.equal(await users.readManagedUserIdentity("id"), row);
  assert.deepEqual(await users.resetManagedUserPassword("id", "synthetic", 12), { userName: "47" }); assert.deepEqual(h.query.mock.calls[2][1], ["id", "synthetic", 12]);
  h.query.mockResolvedValue({ rows: [{ n: 0 }] }); assert.equal(await users.countManagedAdministrators(), 0);
});
it("propagates readiness and user SQL errors by identity", async () => {
  const marker = Error("synthetic readiness"); h.ready.mockRejectedValueOnce(marker); await assert.rejects(users.deleteManagedUser("id"), e => e === marker); assert.equal(h.query.mock.calls.length, 0);
  h.query.mockRejectedValue(marker); await assert.rejects(users.hasManagedUserName("name", "id"), e => e === marker);
});
