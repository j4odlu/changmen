import { expect, it } from "vitest";
import { resolveReadUserIds, resolveVisibleUserIds, resolveAdminMonthReportScope } from "./role_filter.js";
import { checkActionAuth, TEAM_READ_ACTIONS, LEADER_ALLOWED_ACTIONS } from "./action_permissions.js";

const rows = ["gb", "cw", "kk", "other"].map(team_id => ({ team_id, id: team_id + "-member" }));
const gb14 = { id: "GB14", teamId: "gb", role: "user", readTeamIds: ["cw"] };
const gb12 = { id: "GB12", teamId: "gb", role: "leader", readTeamIds: ["cw", "kk"] };

it("restricts a normal viewer to granted departments and the read action list", () => {
  expect([...resolveReadUserIds(gb14, rows)]).toEqual(["cw-member"]);
  expect(resolveAdminMonthReportScope(gb14, { teamId: "kk" }, rows)).toHaveProperty("error");
  expect(resolveAdminMonthReportScope(gb14, { userId: "kk-member" }, rows)).toHaveProperty("error");
  expect(resolveAdminMonthReportScope(gb14, { teamId: "cw" }, rows)).toEqual({ userIds: ["cw-member"] });
  expect(resolveAdminMonthReportScope(gb14, {}, [])).toEqual({ userIds: [] });
  for (const action of TEAM_READ_ACTIONS) {
    expect(LEADER_ALLOWED_ACTIONS.has(action)).toBe(true);
    expect(checkActionAuth(action, gb14)).toBeNull();
    expect(checkActionAuth(action, { ...gb14, readTeamIds: [] })).toMatchObject({ success: 0 });
  }
  for (const action of ["ResetPassword", "UpdateAccountMultiply", "UpdateUserBetTarget", "DeleteOrders", "TeamViewPermissions", "UserTradeAccounts", "OrderLogs"])
    expect(checkActionAuth("Client_Admin" + action, gb14)).toMatchObject({ success: 0 });
});

it("keeps GB12 management separate from combined and single-department reports", () => {
  expect([...resolveVisibleUserIds(gb12, rows)]).toEqual(["gb-member"]);
  expect([...resolveReadUserIds(gb12, rows)]).toEqual(["gb-member", "cw-member", "kk-member"]);
  expect(resolveAdminMonthReportScope(gb12, { teamId: "kk" }, rows)).toEqual({ userIds: ["kk-member"] });
  expect(resolveAdminMonthReportScope(gb12, { teamId: "kk", userId: "cw-member" }, rows)).toHaveProperty("error");
  expect(resolveAdminMonthReportScope(gb12, { teamId: "other" }, rows)).toHaveProperty("error");
  expect(checkActionAuth("Client_AdminTeamViewPermissions", gb12)).toMatchObject({ success: 0 });
  expect(resolveReadUserIds({ role: "admin" }, rows)).toBeNull();
});
