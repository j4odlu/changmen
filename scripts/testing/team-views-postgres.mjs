import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { withTemporaryPostgres } from "./temporary-postgres.mjs";
import { ensureRouterCompiled } from "../../server/backend/scripts/ensure-router-compiled.mjs";
import { RDS_MIGRATIONS } from "../../rds/maintenance/apply-rds-schema.mjs";
import { runRdsMigrations } from "../../rds/maintenance/rds-migrations.mjs";
import { readRdsMigrationSql } from "../../rds/maintenance/assets.mjs";

ensureRouterCompiled();
await withTemporaryPostgres(async () => {
  process.env.JWT_SECRET = randomUUID();
  const db = await import("../../rds/index.js");
  const pool = db.getPgPool();
  const migration = "047_team_view_permissions.sql";
  async function migrate(names) {
    const client = await pool.connect();
    try { return await runRdsMigrations(client, names, { readSql: readRdsMigrationSql, log() {} }); }
    finally { client.release(); }
  }

  try {
    await migrate(RDS_MIGRATIONS.filter(name => name !== migration));
    const admin = await import("../../server/backend/core/account/admin_service.js");
    const { callEsportAction } = await import("../../server/backend/core/esport-api/router.js");
    const password = randomUUID();
    const ids = {};
    for (const name of ["CW", "KK", "GB", "ZZ"])
      await admin.upsertTeam(name.toLowerCase(), name);
    for (const [name, role, team] of [
      ["GB14", "user", "gb"], ["GB12", "leader", "gb"], ["CW1", "user", "cw"],
      ["KK1", "user", "kk"], ["ZZ1", "user", "zz"], ["manager", "admin", null],
    ]) {
      ids[name] = (await admin.createAdminUser(name, password)).id;
      await admin.setAdminUserRole(ids[name], role, team);
    }
    assert.deepEqual(await migrate([migration]), [migration]);
    const placedAt = new Date(2026, 11, 17, 12).getTime();
    for (const [i, name] of ["GB14", "CW1", "KK1", "ZZ1"].entries()) {
      await pool.query("INSERT INTO football_orders(user_id, client_id, placed_at, created_at, stake) VALUES($1,$2,$3,$3,100)",
        [ids[name], name, placedAt]);
      await pool.query("INSERT INTO orders(user_id, player_id, order_id, provider, create_at, bet_money, link) VALUES($1,$2,$3,'OB',$4,100,$5)",
        [ids[name], i + 1, name, placedAt, placedAt + i]);
    }
    const tokens = {};
    for (const userName of ["GB14", "GB12", "manager"]) {
      const login = await callEsportAction("Client_Login", { userName, password }, "");
      assert.equal(login.success, 1, login.msg);
      tokens[userName] = login.info.token;
    }
    async function call(name, action, body = {}, success = 1) {
      const result = await callEsportAction("Client_" + action, body, tokens[name]);
      assert.equal(result.success, success, name + " " + action + " " + result.msg);
      return result.info;
    }
    for (const [name, teams, members] of [
      ["GB14", ["cw"], ["CW1"]], ["GB12", ["cw", "kk"], ["CW1", "GB12", "GB14", "KK1"]],
    ]) {
      assert.deepEqual((await call(name, "GetUserInfo")).ReadTeamIds, teams);
      const list = await call(name, "AdminUsers");
      assert.deepEqual(list.map(u => u.userName).sort(), members);
      assert.equal(list.find(u => u.userName === "CW1").readOnly, true);
      assert.equal((await call(name, "AdminDashboard")).userCount, members.length);
      const orderOwners = members.filter(member => member !== "GB12").map(member => ids[member]).sort();
      for (const action of ["AdminOrders", "AdminFootballOrders", "AdminOrdersMatrix"]) {
        const page = await call(name, action, { date: "2026-12-17" });
        assert.deepEqual(page.list.map(o => o.userId).sort(), orderOwners, name + " " + action);
        assert.equal(page.total, orderOwners.length);
      }
      for (const action of ["AdminPlatformAnalytics",
        "AdminValueBetAnalytics", "AdminBlackMoney", "AdminMonthReport", "AdminFootballMonthReport"])
        await call(name, action, { month: "2026-12", teamId: "cw" });
      for (const action of ["AdminMonthReport", "AdminFootballMonthReport", "AdminBlackMoney"])
        await call(name, action, { month: "2026-12", teamId: "zz" }, 0);
      for (const action of ["AdminUpdateAccountMultiply", "AdminResetPassword", "AdminUpdateUserBetTarget",
        "AdminTeamViewPermissions", "AdminUserTradeAccounts", "AdminUserConfigDetail"])
        await call(name, action, { userId: ids.CW1, password: randomUUID(), accountId: 1, multiply: 2 }, 0);
    }
    await call("GB14", "AdminMonthReport", { month: "2026-12", teamId: "kk" }, 0);
    await call("GB12", "AdminMonthReport", { month: "2026-12", teamId: "kk" });
    const update = teamIds => ({ userId: ids.GB14, teamIds: JSON.stringify(teamIds) });
    await call("manager", "AdminTeamViewPermissions", update(["missing"]), 0);
    assert.deepEqual((await call("GB14", "GetUserInfo")).ReadTeamIds, ["cw"]);
    await call("manager", "AdminTeamViewPermissions", update([]));
    await call("GB14", "AdminUsers", {}, 0);
    assert.deepEqual(await migrate([migration]), []);
    await call("GB14", "AdminUsers", {}, 0);
    await call("manager", "AdminTeamViewPermissions", update(["kk"]));
    assert.deepEqual((await call("GB14", "AdminUsers")).map(u => u.userName), ["KK1"]);
    console.log("PASS: migrated departments, authenticated reads, existing roles, atomic rollback, revocation and reassignment");
  }
  finally { await pool.end(); }
});
