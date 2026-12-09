import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
// eslint-disable-next-line no-restricted-imports -- Standalone Node integration test with an isolated database.
import { test } from "node:test";
import { applyRdsSchema } from "@changmen/db/maintenance/apply-rds-schema.mjs";
import { withTemporaryPostgres } from "./temporary-postgres.mjs";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Zp8AAAAASUVORK5CYII=";
await withTemporaryPostgres(async () => {
  const db = await import("../../rds/index.js");
  const service = await import("../../server/backend/core/account/account_service.js");
  const access = await import("../../server/backend/core/account/money_log_evidence_service.js");
  const { verifyRdsSchema } = await import("../../rds/maintenance/rds-schema-check.mjs");
  const { maintainMoneyLogEvidence } = await import("../../rds/maintenance/apply-money-log-evidence.mjs");
  const pool = db.getPgPool();
  try {
    const client = await pool.connect();
    try {
      await applyRdsSchema(client);
      await verifyRdsSchema(client);
      await test("maintenance defaults to read-only and creates only the missing screenshot table when explicit", async () => {
        await client.query("DROP TABLE IF EXISTS money_log_evidence");
        await assert.rejects(() => maintainMoneyLogEvidence(client), /尚未就绪/);
        assert.equal((await client.query("SELECT to_regclass('money_log_evidence') AS name")).rows[0].name, null);
        assert.deepEqual(await maintainMoneyLogEvidence(client, { apply: true }), { ready: true, applied: true });
        assert.deepEqual(await maintainMoneyLogEvidence(client), { ready: true, applied: false });
      });
    }
    finally { client.release(); }
    const owner = randomUUID(); const other = randomUUID();
    for (const id of [owner, other]) {
      await pool.query("INSERT INTO users(id,user_name,password_hash,created_at,updated_at) VALUES($1,$2,'synthetic',1,1)", [id, id]);
      await pool.query("INSERT INTO profiles(id,user_name,created_at,updated_at) VALUES($1,$2,1,1) ON CONFLICT DO NOTHING", [id, id]);
    }
    const created = await service.handleCreateTagPlatform({ platform: "evidence-test", playerName: "proof", provider: "OB", venueMemberId: "evidence-one" }, owner);
    assert(created.ok);
    const playerId = Number(created.info.playerId);
    const input = { playerId, type: "Lose", money: 80, currency: "CNY", createAt: Date.now() };
    let logId;
    await test("only OB can add losses; other platforms retain funding and historical loss editing", async () => {
      const nonOb = await service.handleCreateTagPlatform({ platform: "OB", playerName: "non-ob", provider: "RAY", venueMemberId: "evidence-non-ob" }, owner);
      assert(nonOb.ok);
      const nonObId = Number(nonOb.info.playerId);
      const request = { ...input, playerId: nonObId, provider: "OB", evidenceDataUrl: png };
      const rejected = await service.handleSaveMoneyLog(request, owner);
      assert.equal(rejected.ok, false);
      assert.match(rejected.msg, /仅支持 OB/);
      assert.equal((await service.handleSaveMoneyLog({ ...request, type: ["Lose"], evidenceDataUrl: undefined }, owner)).ok, false);
      assert.equal((await db.fetchMoneyLogsByPlayer(nonObId, owner)).length, 0);
      for (const type of ["Recharge", "Withdraw"]) {
        const funding = await service.handleSaveMoneyLog({ ...request, type }, owner);
        assert.equal(funding.ok, true);
        assert.equal((await service.handleSaveMoneyLog({ ...request, logId: funding.info.ID }, owner)).ok, false);
        assert.equal((await db.fetchMoneyLogById(funding.info.ID, owner)).type, type);
      }
      const legacy = await db.upsertMoneyLog({ user_id: owner, player_id: nonObId, type: "Lose", money: 12, currency: "CNY" });
      assert.equal((await service.handleSaveMoneyLog({ ...request, logId: legacy.id, evidenceDataUrl: undefined }, owner)).ok, false);
      assert.equal((await service.handleSaveMoneyLog({ ...request, logId: legacy.id }, owner)).ok, true);
      assert.equal(await access.getUserMoneyLogEvidence(Number(legacy.id), owner), png);
    });
    await test("new loss records require a real image; recharge and withdrawal remain unaffected", async () => {
      assert.equal((await service.handleSaveMoneyLog({ ...input, type: ["Lose"] }, owner)).ok, false);
      assert.equal((await service.handleSaveMoneyLog(input, owner)).ok, false);
      assert.equal((await db.fetchMoneyLogsByPlayer(playerId, owner)).length, 0);
      assert.equal((await service.handleSaveMoneyLog({ ...input, evidenceDataUrl: "data:image/png;base64,YWJj" }, owner)).ok, false);
      for (const type of ["Recharge", "Withdraw"]) {
        const funding = await service.handleSaveMoneyLog({ ...input, type }, owner);
        assert.equal(funding.ok, true);
        assert.equal((await service.handleSaveMoneyLog({ ...input, logId: funding.info.ID, evidenceDataUrl: png }, owner)).ok, false);
        assert.equal((await db.fetchMoneyLogById(funding.info.ID, owner)).type, type);
        const otherFundingType = type === "Recharge" ? "Withdraw" : "Recharge";
        assert.equal((await service.handleSaveMoneyLog({ ...input, logId: funding.info.ID, type: otherFundingType }, owner)).ok, true);
      }
      await service.handleUpdateBalance({ playerId, balance: 123.45 }, owner);
      const result = await service.handleSaveMoneyLog({ ...input, evidenceDataUrl: png, deleteAccountAfterSave: "true" }, owner);
      assert.equal(result.ok, true);
      assert.equal(result.info.accountDeleted, true);
      logId = result.info.ID;
      assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
    });
    await test("new losses soft delete the account, preserve its balance and history, and reject duplicate retries", async () => {
      assert.equal(await db.fetchPlayerById(playerId), null);
      const deleted = (await db.fetchDeletedAccountRecordsByOwner(owner)).find(row => row.accountId === playerId);
      assert(deleted?.deletedAt);
      assert.equal(deleted.balance, 123.45);
      assert.equal(deleted.deleteDescription, "账户被黑");
      assert.equal(deleted.deletionType, "loss");
      const before = await db.fetchMoneyLogsByPlayer(playerId, owner);
      assert.equal(before.length, 3);
      assert.equal((await service.handleSaveMoneyLog({ ...input, evidenceDataUrl: png }, owner)).ok, false);
      assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), before);
      assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
      // Restore through the public create flow to continue testing edits of an active account.
      const restored = await service.handleCreateTagPlatform({ platform: "evidence-test", playerName: "proof", provider: "OB", venueMemberId: "evidence-one" }, owner);
      assert.equal(restored.ok, true);
      assert.equal(Number(restored.info.playerId), playerId);
      assert.equal(Object.hasOwn((await db.fetchPlayerById(playerId)).accountData, "_deletion"), false);
    });
    await test("legacy loss saves do not delete and invalid amounts cannot create records or delete accounts", async () => {
      const created = await service.handleCreateTagPlatform({ platform: "compatibility", playerName: "legacy", provider: "OB", venueMemberId: "evidence-legacy" }, owner);
      const id = Number(created.info.playerId);
      const request = { ...input, playerId: id, evidenceDataUrl: png };
      for (const money of ["abc", "12abc", "", null, true, 0, -1, Infinity]) {
        assert.equal((await service.handleSaveMoneyLog({ ...request, money, deleteAccountAfterSave: "true" }, owner)).ok, false);
        assert.equal((await db.fetchMoneyLogsByPlayer(id, owner)).length, 0);
        assert(await db.fetchPlayerById(id));
      }
      const result = await service.handleSaveMoneyLog(request, owner);
      assert.equal(result.ok, true);
      assert.notEqual(result.info.accountDeleted, true);
      assert(await db.fetchPlayerById(id));
    });
    await test("concurrent explicitly confirmed loss requests commit only one record and one deletion", async () => {
      const created = await service.handleCreateTagPlatform({ platform: "concurrency", playerName: "race", provider: "OB", venueMemberId: "evidence-concurrent" }, owner);
      const id = Number(created.info.playerId);
      await pool.query(`CREATE FUNCTION delay_loss_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(0.1); RETURN NEW; END $$;
        CREATE TRIGGER delay_loss_fixture BEFORE INSERT ON money_log_evidence FOR EACH ROW EXECUTE FUNCTION delay_loss_fixture()`);
      try {
        const request = { ...input, playerId: id, evidenceDataUrl: png, deleteAccountAfterSave: true };
        const results = await Promise.all([service.handleSaveMoneyLog(request, owner), service.handleSaveMoneyLog(request, owner)]);
        assert.equal(results.filter(row => row.ok && row.info.accountDeleted).length, 1);
        assert.equal((await db.fetchMoneyLogsByPlayer(id, owner)).length, 1);
        assert.equal(await db.fetchPlayerById(id), null);
      }
      finally { await pool.query("DROP TRIGGER delay_loss_fixture ON money_log_evidence; DROP FUNCTION delay_loss_fixture()"); }
    });
    await test("a deletion failure rolls back the new money row and screenshot and keeps the account active", async () => {
      const before = await db.fetchMoneyLogsByPlayer(playerId, owner);
      const evidenceBefore = (await pool.query("SELECT count(*)::int AS n FROM money_log_evidence")).rows[0].n;
      await pool.query(`CREATE FUNCTION fail_loss_delete_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic loss deletion failure'; END $$;
        CREATE TRIGGER fail_loss_delete_fixture BEFORE UPDATE OF deleted_at ON players FOR EACH ROW EXECUTE FUNCTION fail_loss_delete_fixture()`);
      try {
        const result = await service.handleSaveMoneyLog({ ...input, evidenceDataUrl: png, deleteAccountAfterSave: true }, owner);
        assert.equal(result.ok, false);
        assert.match(result.msg, /synthetic loss deletion failure/);
        assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), before);
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM money_log_evidence")).rows[0].n, evidenceBefore);
        assert(await db.fetchPlayerById(playerId));
      }
      finally { await pool.query("DROP TRIGGER fail_loss_delete_fixture ON players; DROP FUNCTION fail_loss_delete_fixture()"); }
    });
    await test("a failed screenshot update rolls back the money edit and retains the original screenshot", async () => {
      const before = await db.fetchMoneyLogById(logId, owner);
      await pool.query(`CREATE FUNCTION fail_evidence_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic attachment failure'; END $$;
        CREATE TRIGGER fail_evidence_fixture BEFORE INSERT OR UPDATE ON money_log_evidence FOR EACH ROW EXECUTE FUNCTION fail_evidence_fixture()`);
      try {
        assert.equal((await service.handleSaveMoneyLog({ ...input, logId, money: 999, evidenceDataUrl: png }, owner)).ok, false);
        assert.deepEqual(await db.fetchMoneyLogById(logId, owner), before);
        assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
      }
      finally { await pool.query("DROP TRIGGER fail_evidence_fixture ON money_log_evidence; DROP FUNCTION fail_evidence_fixture()"); }
    });
    await test("legacy losses need evidence on edit; existing evidence survives omitted attachment fields", async () => {
      const legacy = await db.upsertMoneyLog({ user_id: owner, player_id: playerId, type: "Lose", money: 12, currency: "CNY" });
      for (const type of ["Recharge", "Withdraw"]) {
        assert.equal((await service.handleSaveMoneyLog({ ...input, logId: legacy.id, type }, owner)).ok, false);
        assert.equal((await db.fetchMoneyLogById(legacy.id, owner)).type, "Lose");
      }
      assert.equal(await access.getUserMoneyLogEvidence(Number(legacy.id), owner), null);
      assert.equal((await service.handleSaveMoneyLog({ ...input, logId: legacy.id }, owner)).ok, false);
      assert.equal((await db.fetchMoneyLogById(legacy.id, owner)).money, 12);
      assert.equal((await service.handleSaveMoneyLog({ ...input, logId: legacy.id, evidenceDataUrl: png }, owner)).ok, true);
      assert.equal((await service.handleSaveMoneyLog({ ...input, logId, money: 99 }, owner)).ok, true);
      assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
      const logs = await db.fetchMoneyLogsByPlayer(playerId, owner);
      assert(!JSON.stringify(logs).includes("base64"));
    });
    await test("evidence respects owner and team visibility and cannot be attached to foreign logs", async () => {
      assert.equal(await access.getUserMoneyLogEvidence(logId, other), null);
      assert.equal(await access.getAdminMoneyLogEvidence(logId, { id: other, role: "leader" }), null);
      assert.equal(await access.getAdminMoneyLogEvidence(logId, { id: other, role: "admin" }), png);
      await pool.query("INSERT INTO teams(id,name,created_at,updated_at) VALUES('evidence-a','A',1,1),('evidence-b','B',1,1)");
      await pool.query("UPDATE users SET team_id='evidence-a' WHERE id=$1", [owner]);
      await pool.query("UPDATE users SET team_id='evidence-b' WHERE id=$1", [other]);
      assert.equal(await access.getAdminMoneyLogEvidence(logId, { id: owner, role: "leader", teamId: "evidence-a" }), png);
      assert.equal(await access.getAdminMoneyLogEvidence(logId, { id: other, role: "leader", teamId: "evidence-b" }), null);
      await assert.rejects(() => access.getAdminMoneyLogEvidence(logId, { id: other, role: "user" }));
      assert.equal((await service.handleSaveMoneyLog({ ...input, logId, evidenceDataUrl: png }, other)).ok, false);
      const otherAccount = await service.handleCreateTagPlatform({ platform: "evidence-test", playerName: "other", provider: "OB", venueMemberId: "evidence-two" }, owner);
      assert.equal((await service.handleSaveMoneyLog({ ...input, logId, playerId: otherAccount.info.playerId, evidenceDataUrl: png }, owner)).ok, false);
    });
    await test("soft deleting the account retains the screenshot along with its money record", async () => {
      assert.equal((await service.handleDeletePlayer({ playerId, description: "账户被黑" }, owner)).ok, true);
      const deleted = (await db.fetchDeletedAccountRecordsByOwner(owner)).find(row => row.accountId === playerId);
      assert.equal(deleted.deleteDescription, "账户被黑");
      assert.equal(deleted.deletionType, "manual");
      assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
      assert.equal(await access.getAdminMoneyLogEvidence(logId, { id: other, role: "admin" }), png);
    });
    await test("repeating additive maintenance preserves existing screenshots and money", async () => {
      const before = await db.fetchMoneyLogsByPlayer(playerId, owner);
      const connection = await pool.connect();
      try { await maintainMoneyLogEvidence(connection, { apply: true }); }
      finally { connection.release(); }
      assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), before);
      assert.equal(await access.getUserMoneyLogEvidence(logId, owner), png);
    });
  }
  finally { await pool.end(); }
});
