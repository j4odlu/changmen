import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkActionAuth } from "../auth/action_permissions.js";
import { listAdminBlackMoney } from "./admin_black_money.js";

const ports = vi.hoisted(() => ({ query: vi.fn(), profiles: vi.fn(), teams: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchAdminBlackMoney: ports.query, fetchProfilesAdmin: ports.profiles, fetchTeams: ports.teams }));
const admin = { id: "admin", role: "admin" };
const leader = { id: "leader", role: "leader", teamId: "a" };
beforeEach(() => {
  vi.clearAllMocks();
  ports.profiles.mockResolvedValue([{ id: "member", team_id: "a" }, { id: "other", team_id: "b" }]);
  ports.teams.mockResolvedValue([]);
  ports.query.mockResolvedValue({ list: [], totals: [], total: 0 });
});
describe("黑钱查询权限与筛选", () => {
  it("rejects anonymous and ordinary users, allows administrators and leaders", async () => {
    expect(checkActionAuth("Client_AdminBlackMoney", null)?.success).toBe(0);
    expect(checkActionAuth("Client_AdminBlackMoney", { role: "user" })?.success).toBe(0);
    expect(checkActionAuth("Client_AdminBlackMoney", leader)).toBeNull();
    expect(checkActionAuth("Client_AdminBlackMoney", admin)).toBeNull();
    await expect(listAdminBlackMoney({}, { role: "user" })).rejects.toThrow("无管理权限");
    expect(ports.query).not.toHaveBeenCalled();
  });
  it("restricts a leader to current team members and rejects cross-team filters", async () => {
    await listAdminBlackMoney({}, leader);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ userIds: ["member"] }));
    ports.query.mockClear();
    await expect(listAdminBlackMoney({ userId: "other" }, leader)).rejects.toThrow("无权");
    await expect(listAdminBlackMoney({ teamId: "b" }, leader)).rejects.toThrow("无权");
    expect(ports.query).not.toHaveBeenCalled();
  });
  it("keeps empty teams restricted, including admin-selected empty teams", async () => {
    ports.profiles.mockResolvedValue([]);
    await listAdminBlackMoney({}, leader);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ userIds: [] }));
    await listAdminBlackMoney({ teamId: "empty" }, admin);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ userIds: [] }));
  });
  it("validates team/user intersection and supports ungrouped users", async () => {
    await expect(listAdminBlackMoney({ userId: "other", teamId: "a" }, admin)).rejects.toThrow("不属于");
    ports.profiles.mockResolvedValue([{ id: "ungrouped" }]);
    await listAdminBlackMoney({ teamId: "__none__" }, admin);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ userIds: ["ungrouped"] }));
  });
  it("queries the entire selected month, caps pagination, and preserves currency and remarks", async () => {
    ports.query.mockResolvedValue({ total: 1, totals: [{ currency: "USDT", money: 12, count: 1 }], list: [
      { id: "7", user_id: "member", user_name: "小王", player_id: "9", money: "12", currency: "USDT", description: "测试", create_at: "100" },
    ] });
    const result = await listAdminBlackMoney({ month: "2026-12", provider: " OB ", keyword: "备注", pageSize: 9999, pageIndex: 2.9 }, admin);
    expect(ports.query).toHaveBeenCalledWith(expect.objectContaining({ startAt: new Date(2026, 11, 1).getTime(), endAt: new Date(2027, 0, 1).getTime(), pageSize: 200, pageIndex: 2, provider: "OB", keyword: "备注" }));
    expect(result.list[0]).toMatchObject({ id: 7, playerId: 9, money: 12, currency: "USDT", description: "测试" });
    expect(result.total).toBe(1);
  });
  it("keeps zero distinct from unknown and uses the account currency independently", async () => {
    ports.query.mockResolvedValue({ list: [
      { account_balance: "12.5", account_currency: "CNY", currency: "USDT" },
      { account_balance: 0, provider: "PredictFun" },
      { account_balance: null },
    ] });
    const { list } = await listAdminBlackMoney({}, admin);
    expect(list[0]).toMatchObject({ accountBalance: 12.5, accountCurrency: "CNY", currency: "USDT" });
    expect(list[1]).toMatchObject({ accountBalance: 0, accountCurrency: "USDT" });
    expect(list[2].accountBalance).toBeNull();
  });
  it("uses only valid successful balance timestamps, never the log edit time", async () => {
    ports.query.mockResolvedValue({ list: [1730000000123, null, 0, -1, "invalid", 9000000000000000].map(time => ({
      balance_updated_at: time,
      updated_at: 1740000000000,
      account_balance: 0,
    })) });
    const { list } = await listAdminBlackMoney({}, admin);
    expect(list.map(row => row.balanceUpdatedAt)).toEqual([1730000000123, null, null, null, null, null]);
  });
  it("handles leap months and defaults to the current local month", async () => {
    await listAdminBlackMoney({ month: "2024-02" }, admin);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ startAt: new Date(2024, 1, 1).getTime(), endAt: new Date(2024, 2, 1).getTime() }));
    const now = new Date();
    await listAdminBlackMoney({}, admin);
    expect(ports.query).toHaveBeenLastCalledWith(expect.objectContaining({ startAt: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), endAt: new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() }));
  });
  it("rejects invalid months and infinite pagination", async () => {
    for (const body of [{ month: "2026-13" }, { month: "bad" }, { month: "2026-12-05" }, { pageIndex: Infinity }])
      await expect(listAdminBlackMoney(body, admin)).rejects.toThrow();
    expect(ports.query).not.toHaveBeenCalled();
  });
});
