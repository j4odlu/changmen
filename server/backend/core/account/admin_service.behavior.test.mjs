import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => Object.fromEntries(["fetchProfilesAdmin", "fetchOrdersAdminStats", "fetchProfileById", "fetchDeletedAccountRecordsByOwner", "updateUserName", "updateUserIsAdmin", "updateUserRole", "updateUserTeamId", "fetchTeams", "upsertTeam", "deleteTeam", "fetchPlatformAnalytics", "fetchArbPairAnalytics", "fetchGameAnalytics", "fetchHourlyAnalytics", "fetchAccountAnalytics", "fetchArbOddsAnalytics", "fetchValueBetOrderAnalytics", "fetchObSingleOrderAnalytics", "fetchValueBetProfitAnalytics"].map(n => [n, vi.fn()])));
const users = vi.hoisted(() => Object.fromEntries(["createManagedUser", "readManagedUserIdentity", "hasManagedUserName", "deleteManagedUser", "resetManagedUserPassword", "countManagedAdministrators", "countManagedTeamMembers"].map(n => [n, vi.fn()])));
const cache = vi.hoisted(() => ({ listProfileRows: vi.fn(), loadAccountsForUser: vi.fn(), loadProfileById: vi.fn() }));
const host = vi.hoisted(() => ({ getAccountsForUser: vi.fn(), updateAccountForUser: vi.fn(), updateUserSetting: vi.fn() }));
const ports = vi.hoisted(() => ({ rank: vi.fn(), orders: vi.fn(), builder: vi.fn() }));
vi.mock("@changmen/db", () => db);
vi.mock("@changmen/db/admin_users.js", () => users);
vi.mock("../db/store.js", () => cache);
vi.mock("../esport-api/store.js", () => ({ default: host }));
vi.mock("./account_store.js", () => ({}));
vi.mock("./order_store.js", async () => ({ ...await import("./order/date_key.js"), listUserProfitRank: ports.rank, listByPlayer: ports.orders }));
vi.mock("./user_presence.js", () => ({ resolvePresenceState: () => ({ isOnline: 1, lastActiveAt: 7 }) }));
vi.mock("../integrations/polymarket/builder_dashboard.js", () => ({ getPolymarketBuilderDashboard: ports.builder }));
import * as service from "./admin_service.js";
const profile = fields => ({ id: "u", user_name: "alice", role: "user", team_id: "t", betting_config: {}, collect_config: {}, preferences: {}, ...fields });
const account = fields => ({ accountId: 7, provider: "OB", platformName: "OB", balance: 12, ...fields });
const admin = { id: "a", role: "admin" }, leader = { id: "l", role: "leader", teamId: "t" };
beforeEach(() => {
  for (const fn of [...Object.values(db), ...Object.values(users), ...Object.values(cache), ...Object.values(host), ...Object.values(ports)]) fn.mockReset();
  db.fetchProfilesAdmin.mockResolvedValue([profile()]); db.fetchProfileById.mockResolvedValue(profile()); db.fetchDeletedAccountRecordsByOwner.mockResolvedValue([]); db.fetchTeams.mockResolvedValue([{ id: "t" }]);
  db.fetchOrdersAdminStats.mockResolvedValue({ count: 99, money: 88, betMoney: 77 }); ports.rank.mockResolvedValue([{ UserID: 7, UserName: "alice", Money: 3, Count: 2, BetMoney: 5 }]); ports.orders.mockResolvedValue([]);
  host.getAccountsForUser.mockReturnValue([account()]); host.updateAccountForUser.mockImplementation(async (_u, _id, patch) => account(patch)); cache.listProfileRows.mockReturnValue([profile()]);
  users.readManagedUserIdentity.mockResolvedValue({ user_name: "alice", is_admin: false }); users.countManagedAdministrators.mockResolvedValue(2); users.countManagedTeamMembers.mockResolvedValue(0);
  for (const name of ["updateUserName", "updateUserIsAdmin", "updateUserRole", "updateUserTeamId", "upsertTeam", "deleteTeam"]) db[name].mockResolvedValue(true);
  for (const name of ["fetchPlatformAnalytics", "fetchArbPairAnalytics", "fetchGameAnalytics", "fetchHourlyAnalytics", "fetchAccountAnalytics", "fetchArbOddsAnalytics"]) db[name].mockResolvedValue([]);
  vi.spyOn(Date, "now").mockReturnValue(1700000000000); vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());
describe("admin account coordinator existing behavior", () => {
  it("shallow-copies settings and preserves inherited-field exclusion", () => {
    const nested = {}, source = Object.assign(Object.create({ inherited: 1 }), { nested }); const result = service.sanitizeSettingForAdmin(source); expect(result).toEqual({ nested }); expect(result.nested).toBe(nested); expect(result).not.toBe(source); for (const value of [null, [], "raw"]) expect(service.sanitizeSettingForAdmin(value)).toEqual({});
  });
  it("recursively masks sensitive keys while preserving ordinary values and source inputs", () => {
    const source = { nested: [{ api_key: "123456789", ordinary: "same" }], value: 7 }; expect(service.redactAdminConfigValue(source)).toEqual({ nested: [{ api_key: { masked: true, hasValue: true, value: "123***789" }, ordinary: "same" }], value: 7 }); expect(source.nested[0].api_key).toBe("123456789");
  });
  it("retains null, empty, short and false sensitive-value masking rules", () => {
    expect(service.redactAdminConfigValue({ token: "", cookie: null, password: "123456", secret: false })).toEqual({ token: "", cookie: null, password: { masked: true, hasValue: true, value: "***" }, secret: { masked: true, hasValue: true, value: "***" } });
  });
  it("keeps legacy setting precedence, betting override and metadata exclusion", () => {
    const result = service.profileSettingForAdmin({ setting: { USERCONFIG: '{"betMoney":1,"BetTarget":"false"}', CollectConfig: '{"OB":true}', Follow: "on", lastLoginIp: "hidden" }, betting_config: { betMoney: 2 } }); expect(result).toEqual({ Follow: "on", betMoney: 2, BetTarget: false, CollectConfig: { OB: true } });
  });
  it("keeps nonlegacy configuration merge and empty collection omission", () => {
    expect(service.profileSettingForAdmin({ preferences: { betMoney: 1, lastActiveAt: 9 }, betting_config: { betMoney: 2 }, collect_config: {} })).toEqual({ betMoney: 2 }); expect(service.profileSettingForAdmin(null)).toEqual({});
  });
  it("denies config details outside visible users before profile or account reload", async () => {
    await expect(service.getAdminUserConfigDetail("other", leader)).rejects.toThrow("无权查看该用户"); expect(cache.loadProfileById).not.toHaveBeenCalled(); expect(cache.loadAccountsForUser).not.toHaveBeenCalled();
  });
  it("parses profile configuration and retains parse errors and redacted raw preferences", async () => {
    db.fetchProfilesAdmin.mockResolvedValue([profile({ preferences: { PROXY: '[{"password":"123456789"}]', broken: "[bad" } })]); const result = await service.getAdminUserConfigDetail(" u ", admin); expect(result.configs.preferences.PROXY[0].password.value).toBe("123***789"); expect(result.parseErrors.broken).toBeTruthy(); expect(result.raw.preferences.broken).toBe("[bad"); expect(cache.loadProfileById.mock.invocationCallOrder[0]).toBeLessThan(cache.loadAccountsForUser.mock.invocationCallOrder[0]);
  });
  it("returns the user's deleted balance snapshots separately without credentials", async () => {
    db.fetchDeletedAccountRecordsByOwner.mockResolvedValue([
      account({ accountId: 8, balance: 0, credit: 999, deleted: true, deletedAt: 123, deleteDescription: "账户被黑", deletionType: "loss", token: "private-token" }),
      account({ accountId: 9, balance: 42.75, deleted: true, deletedAt: 122 }),
    ]);
    const result = await service.getAdminUserConfigDetail("u", admin);
    expect(db.fetchDeletedAccountRecordsByOwner).toHaveBeenCalledExactlyOnceWith("u");
    expect(result.deletedAccounts).toMatchObject([
      { accountId: 8, platform: "OB", platformName: "OB", playerName: "", balance: 0, currency: "CNY", deletedAt: 123, deleteDescription: "账户被黑", deletionType: "loss" },
      { accountId: 9, platform: "OB", platformName: "OB", playerName: "", balance: 42.75, currency: "CNY", deletedAt: 122 },
    ]);
    expect(result.deletedAccounts.every(row => !("token" in row) && !("cookie" in row) && !("gateway" in row))).toBe(true);
    expect(result.configs.ACCOUNT.map(row => row.accountId)).toEqual([7]);
  });
  it("uses SQL totals for unrestricted dashboards and visible rank sums for leaders", async () => {
    expect(await service.getAdminDashboard("day", admin)).toMatchObject({ orderCount: 99, totalMoney: 88, totalBetMoney: 77 }); expect(await service.getAdminDashboard("day", leader)).toMatchObject({ orderCount: 2, totalMoney: 3, totalBetMoney: 5 }); expect(ports.rank).toHaveBeenCalledWith("day", { includeExcluded: true });
  });
  it("keeps zero-order users in profit rows while excluding administrators", async () => {
    db.fetchProfilesAdmin.mockResolvedValue([profile(), profile({ id: "zero", user_name: "zero" }), profile({ id: "a", user_name: "admin", is_admin: true })]); const result = await service.getAdminDashboard("day", admin); expect(result.topProfit.map(row => row.UserName)).toEqual(["alice", "zero"]); expect(result.userCount).toBe(3);
  });
  it("reloads only visible users before mapping and sorting admin user rows", async () => {
    db.fetchProfilesAdmin.mockResolvedValue([profile(), profile({ id: "other", team_id: "x" })]); const result = await service.listAdminUsers("day", leader); expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ id: "u", todayMoney: 3, accountCount: 1, isOnline: 1 }); expect(cache.loadAccountsForUser).toHaveBeenCalledExactlyOnceWith("u");
  });
  it("returns null for absent user details before account reload", async () => {
    expect(await service.getAdminUserDetail("", "day")).toBeNull(); expect(await service.getAdminUserDetail("missing", "day")).toBeNull(); expect(cache.loadAccountsForUser).not.toHaveBeenCalled();
  });
  it("validates username and password before creating a managed user", async () => {
    await expect(service.createAdminUser("bad name", "123456")).rejects.toThrow("用户名仅支持"); await expect(service.createAdminUser("name", "123")).rejects.toThrow("密码至少 6 位"); expect(users.createManagedUser).not.toHaveBeenCalled();
  });
  it("translates only the existing persistence codes and propagates other errors", async () => {
    for (const [code, text] of [["ADMIN_USER_STORAGE_UNAVAILABLE", "RDS 未配置，无法创建用户"], ["ADMIN_USER_NAME_EXISTS", "用户名已存在"], ["ADMIN_USER_PROFILE_CREATE_FAILED", "profiles 创建失败"]]) { users.createManagedUser.mockRejectedValueOnce({ code }); await expect(service.createAdminUser("name", "123456")).rejects.toThrow(text); } const failure = Error("SQL"); users.createManagedUser.mockRejectedValueOnce(failure); await expect(service.createAdminUser("name", "123456")).rejects.toBe(failure);
  });
  it("retains self-deletion and last-administrator protection", async () => {
    await expect(service.deleteAdminUser("u", " u ")).rejects.toThrow("不能删除当前登录账号"); users.readManagedUserIdentity.mockResolvedValue({ user_name: "a", is_admin: true }); users.countManagedAdministrators.mockResolvedValue(1); await expect(service.deleteAdminUser("u", "a")).rejects.toThrow("至少保留一名管理员"); expect(users.deleteManagedUser).not.toHaveBeenCalled();
  });
  it("keeps case-only rename free of duplicate-name reads and reloads after writing", async () => {
    expect(await service.renameAdminUser("u", "Alice", admin)).toEqual({ id: "u", userName: "Alice" }); expect(users.hasManagedUserName).not.toHaveBeenCalled(); expect(db.updateUserName).toHaveBeenCalledWith("u", "Alice"); expect(db.updateUserName.mock.invocationCallOrder[0]).toBeLessThan(cache.loadProfileById.mock.invocationCallOrder[0]);
  });
  it("checks password-reset visibility before password validation or writes", async () => {
    await expect(service.resetAdminUserPassword("other", "", leader)).rejects.toThrow("无权操作该用户"); expect(users.resetManagedUserPassword).not.toHaveBeenCalled();
  });
  it("retains exact case in trade account provider filtering", async () => {
    expect(await service.getAdminUserTradeAccounts("u", " OB ", admin)).toHaveLength(1); expect(await service.getAdminUserTradeAccounts("u", "ob", admin)).toEqual([]);
  });
  it("retains active account rows when deleted-account reads fail", async () => {
    db.fetchDeletedAccountRecordsByOwner.mockRejectedValue(Error("deleted read")); const result = await service.listAdminAccounts(admin); expect(result).toHaveLength(1); expect(console.warn).toHaveBeenCalledWith("[admin] fetchDeletedAccountRecordsByOwner:", "deleted read");
  });
  it("keeps PF credit at zero when order statistics fail", async () => {
    host.getAccountsForUser.mockReturnValue([account({ provider: "PredictFun", platformName: "PredictFun", credit: 9 })]); ports.orders.mockRejectedValue(Error("orders")); const result = await service.listAdminAccounts(admin); expect(result[0].credit).toBe(0); expect(ports.orders).toHaveBeenCalledWith(7, "u");
  });
  it("updates only supported fields with original numeric and boolean conversion", async () => {
    await service.updateAdminAccountFields(" u ", "7", { credit: "9", pause: "false", maxBalance: "bad", description: null, unknown: 1 }, admin); expect(host.updateAccountForUser).toHaveBeenCalledWith("u", 7, { credit: 9, pause: false, maxBalance: 0, description: "" });
  });
  it("blocks PF balance and credit updates before writing and rejects empty patches", async () => {
    host.getAccountsForUser.mockReturnValue([account({ provider: "PredictFun" })]); for (const patch of [{ balance: 0 }, { credit: 0 }]) await expect(service.updateAdminAccountFields("u", 7, patch, admin)).rejects.toThrow("会员充值已下线"); await expect(service.updateAdminAccountFields("u", 7, { unsupported: 1 }, admin)).rejects.toThrow("没有可更新的字段"); expect(host.updateAccountForUser).not.toHaveBeenCalled();
  });
  it("keeps PF default currency follow-up write and fallback to the first result", async () => {
    host.getAccountsForUser.mockReturnValue([account({ provider: "PredictFun" })]); host.updateAccountForUser.mockResolvedValueOnce(account({ provider: "PredictFun", currency: "" })).mockResolvedValueOnce(null); await service.updateAdminAccountFields("u", 7, { pause: true }, admin); expect(host.updateAccountForUser.mock.calls.map(call => call[2])).toEqual([{ pause: true }, { currency: "USDT" }]);
  });
  it("waits for BetTarget persistence before reading the published profile", async () => {
    host.updateUserSetting.mockImplementation(async () => { cache.listProfileRows.mockReturnValue([profile({ betting_config: { BetTarget: true } })]); }); expect((await service.updateAdminUserBetTarget("u", "false", admin)).setting.BetTarget).toBe(false); expect(host.updateUserSetting.mock.invocationCallOrder[0]).toBeLessThan(cache.listProfileRows.mock.invocationCallOrder[0]);
  });
  it("retains role then team then reload order and ignores the original team-write boolean", async () => {
    db.updateUserTeamId.mockResolvedValue(false); await expect(service.setAdminUserRole("u", "leader", "new")).rejects.toThrow("不存在，请先创建");
    db.fetchTeams.mockResolvedValue([{ id: "new" }]); expect(await service.setAdminUserRole("u", "leader", "new")).toMatchObject({ role: "leader", teamId: "new" }); expect(db.updateUserRole.mock.invocationCallOrder[0]).toBeLessThan(db.updateUserTeamId.mock.invocationCallOrder[0]); expect(db.updateUserTeamId.mock.invocationCallOrder[0]).toBeLessThan(cache.loadProfileById.mock.invocationCallOrder[0]);
  });
  it("refuses occupied team deletion before deleting and preserves generated team IDs", async () => {
    users.countManagedTeamMembers.mockResolvedValueOnce(3); await expect(service.deleteTeam("t")).rejects.toThrow("团队内还有 3 个成员"); expect(db.deleteTeam).not.toHaveBeenCalled(); expect(await service.upsertTeam("", " Name ")).toEqual({ id: `t${Date.now().toString(36)}`, name: "Name", parent_team_id: null });
  });
  it("moves teams under existing parents while rejecting self, missing and cyclic parents", async () => {
    db.fetchTeams.mockResolvedValue([{ id: "root", name: "KAXI", parent_team_id: null }, { id: "kk", name: "KK", parent_team_id: "root" }, { id: "cw", name: "CW", parent_team_id: "kk" }]);
    expect(await service.upsertTeam("kk", "KK", "root")).toEqual({ id: "kk", name: "KK", parent_team_id: "root" });
    expect(db.upsertTeam).toHaveBeenLastCalledWith("kk", "KK", "root");
    await expect(service.upsertTeam("kk", "KK", "kk")).rejects.toThrow("不能是当前团队");
    await expect(service.upsertTeam("kk", "KK", "missing")).rejects.toThrow("不存在");
    await expect(service.upsertTeam("root", "KAXI", "cw")).rejects.toThrow("不能把当前团队的下级设为上级团队");
    expect(db.upsertTeam).toHaveBeenCalledTimes(1);
  });
  it("keeps a parent on omitted updates and clears it on an explicit null", async () => {
    db.fetchTeams.mockResolvedValue([{ id: "root", name: "KAXI" }, { id: "kk", name: "KK", parent_team_id: "root" }]);
    expect(await service.upsertTeam("kk", "KK rename")).toEqual({ id: "kk", name: "KK rename", parent_team_id: "root" });
    expect(await service.upsertTeam("kk", "KK rename", null)).toEqual({ id: "kk", name: "KK rename", parent_team_id: null });
    expect(db.upsertTeam.mock.calls.map(call => call[2])).toEqual(["root", null]);
  });
  it("returns only the leader's team subtree and blocks deleting parents with children", async () => {
    db.fetchTeams.mockResolvedValue([{ id: "root", name: "KAXI" }, { id: "kk", name: "KK", parent_team_id: "root" }, { id: "cw", name: "CW", parent_team_id: "root" }, { id: "other", name: "Other" }]);
    expect(await service.listTeams({ id: "l", role: "leader", teamId: "root" })).toEqual([{ id: "root", name: "KAXI" }, { id: "kk", name: "KK", parent_team_id: "root" }, { id: "cw", name: "CW", parent_team_id: "root" }]);
    expect(await service.listTeams(admin)).toHaveLength(4);
    expect(await service.listTeams({ id: "u", role: "user", teamId: "root" })).toEqual([]);
    users.countManagedTeamMembers.mockResolvedValue(0);
    await expect(service.deleteTeam("root")).rejects.toThrow("2 个下级团队");
    expect(db.deleteTeam).not.toHaveBeenCalled();
  });
  it("retains analytics range aliases, parallel reads and visible scope", async () => {
    const result = await service.getPlatformAnalytics({ all: "yes" }, leader); expect(result).toMatchObject({ startMs: 0, endMs: Date.now() + 1 }); expect(db.fetchPlatformAnalytics).toHaveBeenCalledWith(0, Date.now() + 1, ["u"]); expect(db.fetchArbOddsAnalytics.mock.calls.map(call => call[3])).toEqual(["OB", "RAY"]);
  });
  it("defers builder reads until after permission and forwards original references", async () => {
    await expect(service.getPolymarketBuilderDashboard({}, leader)).rejects.toThrow("无管理员权限"); expect(ports.builder).not.toHaveBeenCalled(); const body = {}, result = {}; ports.builder.mockResolvedValue(result); expect(await service.getPolymarketBuilderDashboard(body, admin)).toBe(result); expect(ports.builder).toHaveBeenCalledWith(body, admin);
  });
  it("keeps the retired active-profile hook as a no-op", async () => {
    expect(await service.assertProfileActive("u")).toBeUndefined(); expect(db.fetchProfileById).not.toHaveBeenCalled();
  });
});
