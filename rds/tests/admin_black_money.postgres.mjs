/* eslint-disable no-restricted-imports, antfu/no-top-level-await -- Standalone native Node integration test using an isolated PostgreSQL cluster. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { withTemporaryPostgres } from "../../scripts/testing/temporary-postgres.mjs";

await withTemporaryPostgres(async () => {
  const { getPgPool } = await import("../rds/common.js");
  const { fetchAdminBlackMoney } = await import("../admin_black_money.js");
  const pool = getPgPool();
  const a = "00000000-0000-0000-0000-000000000001";
  const b = "00000000-0000-0000-0000-000000000002";
  const query = filters => fetchAdminBlackMoney({ pageIndex: 1, pageSize: 20, ...filters });
  try {
    await pool.query(`CREATE TABLE profiles (id uuid PRIMARY KEY, user_name text);
      CREATE TABLE players (id bigint PRIMARY KEY, owner_user_id uuid, player_name text, platform_name text, provider text, deleted_at bigint, account_data jsonb DEFAULT '{}', total_balance numeric DEFAULT 0, credit numeric DEFAULT 0);
      CREATE TABLE money_logs (id bigint PRIMARY KEY, user_id uuid, player_id bigint, type text, money float8, currency text, description text, create_at bigint, updated_at bigint)`);
    await pool.query("INSERT INTO profiles VALUES ($1,'甲'),($2,'乙')", [a, b]);
    await pool.query("INSERT INTO players (id,owner_user_id,player_name,platform_name,provider,deleted_at) VALUES (1,$1,'已注销账号','平台甲','OB',1),(2,$2,'另一个账号','平台乙','IM',NULL)", [a, b]);
    await pool.query(`INSERT INTO money_logs VALUES
      (1,$1,1,'Lose',10,'CNY','普通备注',100,100),
      (2,$1,1,'Lose',20,'CNY','字面%_备注',200,200),
      (3,$1,1,'Lose',3,'USDT','美元',200,200),
      (4,$2,2,'Lose',99,'CNY','另一团队',300,300),
      (5,$1,1,'Recharge',1000,'CNY','充值',200,200),
      (6,$1,1,'Withdraw',500,'CNY','提现',200,200)`, [a, b]);
    await test("only Lose rows are returned, with stable pagination and full currency totals", async () => {
      const data = await query({ userId: a, pageSize: 1 });
      assert.equal(data.total, 3); assert.equal(data.list[0].id, 3);
      assert.deepEqual(data.totals, [{ currency: "CNY", money: 30, count: 2 }, { currency: "USDT", money: 3, count: 1 }]);
      assert.equal((await query({ userId: a, pageSize: 1, pageIndex: 2 })).list[0].id, 2);
      const empty = await query({ userId: a, pageIndex: 99 });
      assert.equal(empty.total, 3); assert.deepEqual(empty.list, []);
    });
    await test("each loss shows the latest saved balance including confirmed zero", async () => {
      const balances = async () => (await query({ userId: a })).list.map(row => row.account_balance);
      assert.deepEqual(await balances(), [null, null, null]);
      assert.equal((await query({ userId: a })).list[0].balance_updated_at, null);
      await pool.query("UPDATE players SET total_balance=345 WHERE id=1");
      assert.deepEqual(await balances(), [null, null, null]);
      await pool.query(`UPDATE players SET total_balance=123.45, account_data='{"currency":"CNY","balanceUpdatedAt":123,"balance":99}' WHERE id=1`);
      assert.deepEqual(await balances(), [123.45, 123.45, 123.45]);
      assert.equal((await query({ userId: a })).list[0].account_currency, "CNY");
      assert.deepEqual((await query({ userId: a })).list.map(row => row.balance_updated_at), [123, 123, 123]);
      await pool.query("UPDATE players SET total_balance=0, account_data=jsonb_set(account_data, '{balanceUpdatedAt}', '1740000000123') WHERE id=1");
      assert.deepEqual(await balances(), [0, 0, 0]);
      assert.equal((await query({ userId: a })).list[0].balance_updated_at, 1740000000123);
    });
    await test("PredictFun uses the ledger with legacy credit fallback", async () => {
      await pool.query("UPDATE players SET provider='PredictFun', credit=12 WHERE id=2");
      assert.equal((await query({ userId: b })).list[0].account_balance, 12);
      await pool.query("UPDATE players SET total_balance=34 WHERE id=2");
      assert.equal((await query({ userId: b })).list[0].account_balance, 34);
      await pool.query("UPDATE players SET provider='IM', credit=0, total_balance=0 WHERE id=2");
    });
    await test("empty scopes never widen to all users and user scopes intersect", async () => {
      assert.equal((await query({ userIds: [] })).total, 0);
      assert.equal((await query({ userIds: [a], userId: b })).total, 0);
      assert.equal((await query({ userIds: [a] })).total, 3);
    });
    await test("date boundaries, provider, literal wildcards and injected SQL remain filters", async () => {
      assert.equal((await query({ startAt: 200, endAt: 300, provider: "OB" })).total, 2);
      assert.equal((await query({ keyword: "%_" })).total, 1);
      assert.equal((await query({ keyword: "' OR true --" })).total, 0);
    });
    await test("prefers venue account names, searches both names, and falls back for blank or missing names", async () => {
      const original = await query({ userId: a });
      await pool.query("UPDATE players SET account_data=$1::jsonb WHERE id=1", [JSON.stringify({ venueAccountName: " GB-14 ", token: "synthetic-secret" })]);
      const renamed = await query({ userId: a });
      assert.equal(renamed.list[0].player_name, "GB-14");
      assert.deepEqual(renamed.totals, original.totals);
      assert.equal(renamed.total, original.total);
      assert.equal((await query({ userId: a, keyword: "GB-14" })).total, 3);
      assert.equal((await query({ userId: a, keyword: "已注销账号" })).total, 3);
      assert(!JSON.stringify(renamed).includes("synthetic-secret"));
      assert(!Object.hasOwn(renamed.list[0], "account_data"));
      for (const data of [{ venueAccountName: "   " }, { venueAccountName: null }, {}]) {
        await pool.query("UPDATE players SET account_data=$1::jsonb WHERE id=1", [JSON.stringify(data)]);
        assert.equal((await query({ userId: a })).list[0].player_name, "已注销账号");
      }
    });
    await test("soft-deleted and missing accounts retain records without joining another owner's account", async () => {
      assert.equal((await query({ userId: a })).list[0].player_name, "已注销账号");
      await pool.query(`UPDATE players SET owner_user_id=$1, total_balance=777, account_data='{"balanceUpdatedAt":123}' WHERE id=1`, [b]);
      const data = await query({ userId: a });
      assert.equal(data.total, 3); assert.equal(data.list[0].player_name, "");
      assert.equal(data.list[0].provider, "");
      assert.equal(data.list[0].account_balance, null);
      assert.equal(data.list[0].balance_updated_at, null);
    });
  }
  finally { await pool.end(); }
});
