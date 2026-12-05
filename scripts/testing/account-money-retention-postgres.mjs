import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
// eslint-disable-next-line no-restricted-imports -- Standalone native Node integration test using an isolated PostgreSQL cluster.
import { test } from "node:test";
import { applyRdsSchema } from "@changmen/db/maintenance/apply-rds-schema.mjs";
import { withTemporaryPostgres } from "./temporary-postgres.mjs";

await withTemporaryPostgres(async () => {
  const db = await import("../../rds/index.js");
  const cache = await import("../../server/backend/core/db/store.js");
  const { handleCreateTagPlatform, handleDeletePlayer } = await import("../../server/backend/core/account/account_service.js");
  const { getMonthReport } = await import("../../server/backend/core/account/report_service.js");
  const api = (await import("../../server/backend/core/esport-api/store.js")).default;
  const pool = db.getPgPool();
  try {
    const client = await pool.connect();
    try { await applyRdsSchema(client); }
    finally { client.release(); }
    const owner = randomUUID(); const other = randomUUID();
    for (const id of [owner, other]) {
      await pool.query("INSERT INTO users(id,user_name,password_hash,created_at,updated_at) VALUES($1,$2,'synthetic',1,1)", [id, id]);
      await pool.query("INSERT INTO profiles(id,user_name,created_at,updated_at) VALUES($1,$2,1,1) ON CONFLICT DO NOTHING", [id, id]);
    }
    const body = { platform: "retention-test", playerName: "retention-account", provider: "OB", venueMemberId: "retention-one" };
    const created = await handleCreateTagPlatform(body, owner);
    assert.equal(created.ok, true);
    const playerId = Number(created.info.playerId);
    assert(playerId > 0);
    for (const [type, money] of [["Lose", 80], ["Recharge", 1000], ["Withdraw", 200]]) {
      await db.upsertMoneyLog({ user_id: owner, player_id: playerId, type, money, currency: "CNY", create_at: new Date(2026, 11, 1, 12).getTime() });
    }
    await cache.loadAccountsForUserStrict(owner);
    assert(api.getAccountsForUser(owner).some(row => Number(row.accountId) === playerId));
    const logs = await db.fetchMoneyLogsByPlayer(playerId, owner);
    const before = await getMonthReport("2026-12", owner);
    assert.equal(logs.length, 3);
    assert.equal(before.total.Hacked, 80);
    assert.equal(before.total.Deposit, 1000);
    assert.equal(before.total.Withdraw, 200);
    await test("foreign account deletion is denied and retains all financial records", async () => {
      assert.equal((await handleDeletePlayer({ playerId }, other)).ok, false);
      assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), logs);
      assert.equal((await db.fetchPlayerById(playerId)).deletedAt, null);
    });
    await test("account deletion only soft deletes and removes the active account; all financial history remains", async () => {
      assert.equal((await handleDeletePlayer({ playerId }, owner)).ok, true);
      assert((await db.fetchPlayersByIdsIncludingDeleted([playerId]))[0].deletedAt > 0);
      assert.equal(await db.fetchPlayerById(playerId), null);
      assert(!api.getAccountsForUser(owner).some(row => Number(row.accountId) === playerId));
      assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), logs);
      assert.deepEqual((await getMonthReport("2026-12", owner)).total, before.total);
      const detail = await db.fetchAdminBlackMoney({ userId: owner, pageIndex: 1, pageSize: 20 });
      assert.equal(detail.total, 1);
      assert.equal(detail.list[0].player_name, "retention-account");
      assert.equal(detail.list[0].money, 80);
    });
    await test("repeated deletion and reactivating the same account neither remove nor duplicate money logs", async () => {
      assert.equal((await handleDeletePlayer({ playerId }, owner)).ok, false);
      const restored = await handleCreateTagPlatform(body, owner);
      assert.equal(restored.ok, true);
      assert.equal(Number(restored.info.playerId), playerId);
      assert.deepEqual(await db.fetchMoneyLogsByPlayer(playerId, owner), logs);
      assert.deepEqual((await getMonthReport("2026-12", owner)).total, before.total);
    });
  }
  finally { await pool.end(); }
});
