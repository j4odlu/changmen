import { beforeEach, expect, it, vi } from "vitest";
const ports = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), list: vi.fn(), football: vi.fn() }));
vi.mock("@changmen/db/admin_users.js", () => ({ getTeamViewIds: ports.get, replaceTeamViewIds: ports.save }));
vi.mock("@changmen/db", () => ({ fetchProfilesAdmin: async () => [
  { id: "alice", team_id: "cw" }, { id: "bob", team_id: "kk" }, { id: "carol", team_id: "gb" },
] }));
vi.mock("./admin_service.js", () => ({ listTeams: ports.list }));
vi.mock("./admin_black_money.js", () => ({}));
vi.mock("./money_log_evidence_service.js", () => ({}));
vi.mock("./admin_leaderboard.js", () => ({}));
vi.mock("./report_service.js", () => ({}));
vi.mock("../football/football_order_service.js", () => ({ listAdminFootballOrders: ports.football }));
import { handleAdminAction } from "../esport-api/admin_routes.ts";

const manager = { user: { id: "a", role: "admin" } };
const viewer = { user: { id: "GB14", role: "user", readTeamIds: ["cw"] } };
const action = "Client_AdminTeamViewPermissions";
beforeEach(() => vi.clearAllMocks());

it("loads, replaces and revokes grants for administrators only", async () => {
  const body = { userId: "GB12" };
  ports.get.mockResolvedValue(["cw"]);
  expect(await handleAdminAction(action, body, manager)).toMatchObject({ info: ["cw"] });
  for (const ids of [["cw", "kk"], []]) {
    const form = { ...body, teamIds: JSON.stringify(ids) };
    expect(await handleAdminAction(action, form, viewer)).toMatchObject({ success: 0 });
    expect(await handleAdminAction(action, form, manager)).toMatchObject({ success: 1 });
    expect(ports.save).toHaveBeenLastCalledWith("GB12", ids);
  }
  expect(await handleAdminAction(action, { ...body, teamIds: "null" }, manager)).toMatchObject({ success: 0 });
  expect(ports.save).toHaveBeenCalledTimes(2);
});

it("scopes department lists and football order filters to the viewer", async () => {
  ports.list.mockResolvedValue([{ id: "cw" }, { id: "kk" }]);
  expect(await handleAdminAction("Client_AdminTeams", {}, viewer)).toMatchObject({ info: [{ id: "cw" }] });
  expect(await handleAdminAction("Client_AdminFootballOrders", { userId: "bob" }, viewer)).toMatchObject({ success: 0 });
  expect(ports.football).not.toHaveBeenCalled();
  await handleAdminAction("Client_AdminFootballOrders", { userIds: ["bob"] }, viewer);
  expect(ports.football).toHaveBeenCalledWith(expect.anything(), ["alice"]);
});
