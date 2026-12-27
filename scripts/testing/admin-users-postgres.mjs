import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { withTemporaryPostgres } from "./temporary-postgres.mjs";
import { applyRdsSchema } from "@changmen/db/maintenance/apply-rds-schema.mjs";

await withTemporaryPostgres(async () => {
  process.env.JWT_SECRET = randomUUID();
  const db = await import("../../rds/index.js");
  const admin = await import("../../server/backend/core/account/admin_service.js");
  const cache = await import("../../server/backend/core/db/store.js");
  const pool = db.getPgPool();
  const read = async id => (await pool.query("SELECT u.*,p.preferences FROM users u JOIN profiles p ON p.id=u.id WHERE u.id=$1", [id])).rows[0];
  try {
    const client = await pool.connect();
    try { await applyRdsSchema(client); } finally { client.release(); }
    let alice, bob, root;
    await test("create persists a hashed password and exactly one matching profile", async () => {
      alice = await admin.createAdminUser(" alice ", "synthetic-one");
      bob = await admin.createAdminUser("bob", "synthetic-two");
      root = await admin.createAdminUser("root_test", "synthetic-root");
      assert.equal(alice.userName, "alice");
      const row = await read(alice.id);
      assert.notEqual(row.password_hash, "synthetic-one");
      assert.equal((await pool.query("SELECT password_hash=crypt($2,password_hash) AS valid FROM users WHERE id=$1", [alice.id, "synthetic-one"])).rows[0].valid, true);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM profiles WHERE id=$1", [alice.id])).rows[0].n, 1);
    });
    await test("case-insensitive duplicate creation leaves both tables unchanged", async () => {
      await assert.rejects(admin.createAdminUser("ALICE", "synthetic-three"), /用户名已存在/);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM users")).rows[0].n, 3);
    });
    await test("same-name no-op and case-only rename preserve unrelated preferences", async () => {
      await pool.query("UPDATE profiles SET preferences=$2 WHERE id=$1", [alice.id, { lastActiveAt: 123, Follow: "keep" }]);
      const before = await read(alice.id);
      assert.deepEqual(await admin.renameAdminUser(alice.id, "alice"), alice);
      assert.equal((await read(alice.id)).updated_at, before.updated_at);
      assert.deepEqual(await admin.renameAdminUser(alice.id, "Alice"), { id: alice.id, userName: "Alice" });
      assert.equal((await pool.query("SELECT user_name FROM profiles WHERE id=$1", [alice.id])).rows[0].user_name, "Alice");
      assert.deepEqual((await read(alice.id)).preferences, { lastActiveAt: 123, Follow: "keep" });
      assert.equal(cache.listProfileRows().find(row => row.id === alice.id)?.user_name, "Alice");
    });
    await test("rename conflict is rejected without changing users or profiles", async () => {
      await assert.rejects(admin.renameAdminUser(alice.id, "BOB"), /用户名已存在/);
      assert.equal((await read(alice.id)).user_name, "Alice");
    });
    await test("profile write failure rolls back the existing atomic rename and preserves cache", async () => {
      await pool.query(`CREATE FUNCTION reject_profile_rename() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected profile update'; END $$;
        CREATE TRIGGER reject_profile_rename BEFORE UPDATE OF user_name ON profiles FOR EACH ROW EXECUTE FUNCTION reject_profile_rename()`);
      try { await assert.rejects(admin.renameAdminUser(alice.id, "new_name"), /injected profile update/); }
      finally { await pool.query("DROP TRIGGER reject_profile_rename ON profiles; DROP FUNCTION reject_profile_rename()"); }
      assert.equal((await read(alice.id)).user_name, "Alice");
      assert.equal(cache.listProfileRows().find(row => row.id === alice.id)?.user_name, "Alice");
    });
    await test("password changes retain visibility checks and use database hashing", async () => {
      await assert.rejects(admin.resetAdminUserPassword(alice.id, "synthetic-new", { id: bob.id, role: "user" }), /无权操作该用户/);
      assert.deepEqual(await admin.resetAdminUserPassword(alice.id, "synthetic-new"), { id: alice.id, userName: "Alice" });
      const { rows } = await pool.query("SELECT password_hash=crypt($2,password_hash) AS valid,password_hash=crypt($3,password_hash) AS old FROM users WHERE id=$1", [alice.id, "synthetic-new", "synthetic-one"]);
      assert.equal(rows[0].valid, true); assert.equal(rows[0].old, false);
    });
    await test("password update failure propagates without changing the stored password", async () => {
      const before = (await read(alice.id)).password_hash;
      await pool.query(`CREATE FUNCTION reject_password() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected password update'; END $$;
        CREATE TRIGGER reject_password BEFORE UPDATE OF password_hash ON users FOR EACH ROW EXECUTE FUNCTION reject_password()`);
      try { await assert.rejects(admin.resetAdminUserPassword(alice.id, "synthetic-fail"), /injected password update/); }
      finally { await pool.query("DROP TRIGGER reject_password ON users; DROP FUNCTION reject_password()"); }
      assert.equal((await read(alice.id)).password_hash, before);
    });
    await test("all existing last-admin protections reject before mutation", async () => {
      await admin.setAdminUserRole(root.id, "admin");
      for (const run of [() => admin.deleteAdminUser(root.id), () => admin.setAdminUserAdmin(root.id, false), () => admin.setAdminUserRole(root.id, "user")])
        await assert.rejects(run(), /至少保留一名管理员/);
      assert.equal((await read(root.id)).is_admin, true);
      assert.equal((await read(root.id)).role, "admin");
    });
    await test("self-delete and self-role-change remain forbidden", async () => {
      await assert.rejects(admin.deleteAdminUser(root.id, root.id), /不能删除当前登录账号/);
      await assert.rejects(admin.setAdminUserRole(root.id, "user", undefined, root.id), /不能更改当前登录账号的角色/);
    });
    await test("another administrator permits demotion and cache refresh", async () => {
      await admin.setAdminUserRole(bob.id, "admin");
      assert.deepEqual(await admin.setAdminUserRole(root.id, "user"), { id: root.id, userName: "root_test", role: "user", teamId: null, isAdmin: 0 });
      assert.equal(cache.listProfileRows().find(row => row.id === root.id)?.role, "user");
    });
    await test("team validation, member count and delete results remain unchanged", async () => {
      await assert.rejects(admin.setAdminUserRole(alice.id, "leader"), /团队长必须分配/);
      await admin.upsertTeam("synthetic_team", "Synthetic team");
      await admin.setAdminUserRole(alice.id, "leader", "synthetic_team");
      await assert.rejects(admin.deleteTeam("synthetic_team"), /团队内还有 1 个成员/);
      await admin.setAdminUserRole(alice.id, "user", null);
      assert.deepEqual(await admin.deleteTeam("synthetic_team"), { id: "synthetic_team" });
    });
    await test("soft deletion also works without the optional certificate registry", async () => {
      const temp = await admin.createAdminUser("temp", randomUUID());
      await admin.deleteAdminUser(temp.id, bob.id);
      assert.ok((await read(temp.id)).metadata.adminDeletedAt);
    });
    await test("archive atomically revokes credentials and grants while retaining history and freeing the name", async () => {
      await pool.query(readFileSync(new URL("../../rds/schema/client_certificates.sql", import.meta.url), "utf8"));
      const grants = await import("../../rds/admin_users.js");
      await admin.upsertTeam("audit", "Audit");
      await grants.replaceTeamViewIds(alice.id, ["audit"]);
      const cert = { fingerprint: "a".repeat(64), userId: alice.id, serial: "1", cn: "Alice", pem: "synthetic",
        notBefore: Date.now() - 100, expiresAt: Date.now() + 600000 };
      await db.registerClientCertificate(cert, bob.id);
      const prior = "b".repeat(64);
      await db.registerClientCertificate({ ...cert, fingerprint: prior, serial: "2" }, bob.id);
      await db.revokeClientCertificate(prior, bob.id, "prior reason");
      const ts = new Date(2026, 11, 17, 12).getTime();
      await pool.query("INSERT INTO orders(user_id,player_id,order_id,create_at,provider,link,bet_money) VALUES($1,1,'history',$2,'OB',$2,100)", [alice.id, ts]);
      const ranked = async () => (await db.fetchOrdersForProfitAggregate("2026-12-17")).some(row => row.user_id === alice.id);
      assert.equal(await ranked(), true);
      await pool.query("INSERT INTO money_logs(user_id,player_id,money,create_at,updated_at) VALUES($1,1,123,1,1)", [alice.id]);
      const login = await db.authSignIn("Alice", "synthetic-new", {}, { browserSession: true });
      assert.equal((await db.authGetUser(login.accessToken)).userId, alice.id);
      assert.equal((await db.authResolveBrowserSession(login.browserSession.token)).userId, alice.id);
      await cache.loadProfileById(alice.id);
      await pool.query("ALTER TABLE client_certificate_audit ADD CONSTRAINT reject_archive CHECK(operation <> 'REVOKE') NOT VALID");
      try {
        await assert.rejects(admin.deleteAdminUser(alice.id, bob.id), /reject_archive/);
        assert.equal((await read(alice.id)).user_name, "Alice");
        assert.equal((await db.getClientCertificate(cert.fingerprint)).revoked_at, null);
        assert.equal((await db.authResolveBrowserSession(login.browserSession.token)).userId, alice.id);
        assert.deepEqual(await grants.getTeamViewIds(alice.id), ["audit"]);
        assert.ok(cache.getProfileById(alice.id));
      } finally { await pool.query("ALTER TABLE client_certificate_audit DROP CONSTRAINT reject_archive"); }
      assert.deepEqual(await admin.deleteAdminUser(alice.id, bob.id), { id: alice.id, userName: "Alice" });
      const archived = await read(alice.id);
      assert.equal(await ranked(), false);
      assert.equal(archived.metadata.adminDeletedBy, bob.id);
      assert.equal(archived.metadata.archivedUserName, "Alice");
      assert.equal(archived.metadata.active_session_id, "logged_out");
      assert.equal(cache.getProfileById(alice.id), null);
      assert.equal(await db.fetchProfileById(alice.id), null);
      assert.equal((await db.fetchProfilesAdmin()).some(u => u.id === alice.id), false);
      assert.equal((await db.fetchProfiles()).some(u => u.id === alice.id), false);
      assert.deepEqual(await grants.getTeamViewIds(alice.id), []);
      await assert.rejects(grants.replaceTeamViewIds(alice.id, ["audit"]));
      assert.equal(await db.authGetUser(login.accessToken), null);
      assert.equal((await db.authRefreshToken(login.refreshToken)).revoked, true);
      assert.equal((await db.authResolveBrowserSession(login.browserSession.token)).userId, undefined);
      assert.equal(await db.authSignIn("Alice", "synthetic-new"), null);
      assert.equal((await db.getClientCertificate(cert.fingerprint)).revoked_by, bob.id);
      assert.equal((await db.getClientCertificate(prior)).revoke_reason, "prior reason");
      assert.equal((await pool.query("SELECT * FROM client_certificate_audit WHERE user_id=$1 AND operation='REVOKE'", [alice.id])).rowCount, 2);
      await assert.rejects(db.registerClientCertificate({ ...cert, fingerprint: "c".repeat(64) }, bob.id), /注销/);
      const next = await admin.createAdminUser("Alice", "different-password");
      assert.notEqual(next.id, alice.id);
      assert.equal((await db.authSignIn("Alice", "different-password")).userId, next.id);
      assert.deepEqual(await grants.getTeamViewIds(next.id), []);
      for (const table of ["orders", "money_logs"]) {
        const history = await pool.query(`SELECT user_id FROM ${table} WHERE user_id=ANY($1::uuid[])`, [[alice.id, next.id]]);
        assert.deepEqual(history.rows, [{ user_id: alice.id }]);
      }
      assert.equal((await read(bob.id)).user_name, "bob");
      await assert.rejects(admin.deleteAdminUser(alice.id), /用户不存在/);
      await assert.rejects(admin.resetAdminUserPassword(alice.id, "synthetic-missing"), /用户不存在/);
    });
    await test("concurrent deletions preserve a last administrator and never archive the same UUID twice", async () => {
      await admin.setAdminUserRole(root.id, "admin");
      const outcomes = await Promise.allSettled([admin.deleteAdminUser(root.id), admin.deleteAdminUser(bob.id)]);
      assert.equal(outcomes.filter(o => o.status === "fulfilled").length, 1);
      assert.match(outcomes.find(o => o.status === "rejected").reason.message, /至少保留一名管理员/);
      const remaining = await pool.query("SELECT id FROM users WHERE is_admin");
      assert.equal(remaining.rowCount, 1);
      const testUser = await admin.createAdminUser("duplicate_delete", randomUUID());
      const twice = await Promise.allSettled([admin.deleteAdminUser(testUser.id), admin.deleteAdminUser(testUser.id)]);
      assert.equal(twice.filter(o => o.status === "fulfilled").length, 1);
      assert.match(twice.find(o => o.status === "rejected").reason.message, /用户不存在/);
    });
  } finally { await pool.end(); }
});
