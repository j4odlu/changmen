import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ fetch: vi.fn(), fetchTeams: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchProfilesAdmin: h.fetch, fetchTeams: h.fetchTeams }));
import { UNGROUPED_TEAM_ID, resolveVisibleUserIds, getVisibleUserIds, filterProfiles, filterUserIdsByTeam, resolveAdminMonthReportScope, getAdminMonthReportScope } from "./role_filter.js";
const leader = { id: "leader", role: "leader", teamId: "team" };
const rows = [{ id: "first", team_id: "team" }, { id: "second", teamId: "team" }, { id: "other", team_id: "other" }, { id: "none" }];
beforeEach(() => { vi.resetAllMocks(); h.fetch.mockResolvedValue(rows); h.fetchTeams.mockResolvedValue([]); });

describe("admin visibility and report scope behavior", () => {
  it("retains unrestricted null and strict admin flag comparisons", () => {
    for (const caller of [null, undefined, { role: "admin" }, { is_admin: 1 }, { isAdmin: true }]) expect(resolveVisibleUserIds(caller, rows)).toBeNull();
    for (const caller of [{ id: 7, is_admin: "1" }, { id: 7, isAdmin: "true" }, { id: 7, role: "Leader" }]) expect([...resolveVisibleUserIds(caller, rows)]).toEqual(["7"]);
  });
  it("keeps caller team fallback different from row nullish team precedence", () => {
    const profiles = [{ id: "blank", team_id: "", teamId: "team" }, { id: "null", team_id: null, teamId: "team" }, { id: "zero", team_id: 0, teamId: "team" }, { id: "trim", team_id: " team " }];
    expect([...resolveVisibleUserIds({ ...leader, teamId: "", team_id: "team" }, profiles)]).toEqual(["null", "trim"]);
    expect([...resolveVisibleUserIds({ ...leader, teamId: " team " }, profiles)]).toEqual([]);
    expect(filterUserIdsByTeam(profiles, "0")).toEqual(["zero"]); expect(filterUserIdsByTeam(profiles, UNGROUPED_TEAM_ID)).toEqual(["blank"]);
  });
  it("preserves leader visibility order, duplicate suppression and no-team own-user fallback", () => {
    expect([...resolveVisibleUserIds(leader, [rows[1], rows[0], rows[1]])]).toEqual(["second", "first"]);
    expect([...resolveVisibleUserIds({ ...leader, teamId: 0 }, rows)]).toEqual(["leader"]);
    expect([...resolveVisibleUserIds({ ...leader, teamId: null }, rows)]).toEqual(["leader"]);
    expect([...resolveVisibleUserIds(leader, null)]).toEqual([]);
  });
  it("skips database fetch only for missing caller or admin", async () => {
    for (const caller of [undefined, null, { role: "admin" }]) expect(await getVisibleUserIds(caller)).toBeNull(); expect(h.fetch).not.toHaveBeenCalled();
    expect([...await getVisibleUserIds({ id: "self", role: "user" })]).toEqual(["self"]); expect(h.fetch).toHaveBeenCalledTimes(1);
  });
  it("preserves filter input identity when unrestricted and row identities when restricted", () => {
    for (const profiles of [rows, null, undefined]) expect(filterProfiles(profiles, null)).toBe(profiles);
    const result = filterProfiles(rows, new Set(["first"])); expect(result).toEqual([rows[0]]); expect(result).not.toBe(rows); expect(result[0]).toBe(rows[0]);
    expect(filterProfiles(null, new Set())).toEqual([]); expect(filterProfiles(rows, new Set())).toEqual([]);
  });
  it("keeps raw IDs, duplicates and sparse-array behavior when filtering rows", () => {
    const profiles = [{ id: 1 }, , { id: "1" }, { id: undefined }, { id: null }, { id: 1 }];
    expect(filterProfiles(profiles, new Set(["1"]))).toEqual([profiles[0], profiles[2], profiles[5]]);
    expect(filterUserIdsByTeam(profiles, "")).toEqual(["1", "1", "undefined", "null", "1"]);
    expect(filterUserIdsByTeam(profiles, 0, new Set(["1"]))).toEqual(["1", "1", "1"]);
  });
  it("preserves monthly report error precedence and empty-team result", () => {
    expect(resolveAdminMonthReportScope(leader, { userId: "other", teamId: "other" }, rows)).toEqual({ error: "无权查看该用户的报表" });
    expect(resolveAdminMonthReportScope(leader, { userId: "first", teamId: UNGROUPED_TEAM_ID }, rows)).toEqual({ error: "无权查看该团队的报表" });
    expect(resolveAdminMonthReportScope({ role: "admin" }, { userId: "other", teamId: "team" }, rows)).toEqual({ error: "该用户不属于所选团队" });
    expect(resolveAdminMonthReportScope({ role: "admin" }, { teamId: "missing" }, rows)).toEqual({ userIds: [] });
    expect(resolveAdminMonthReportScope({ role: "admin" }, {}, rows)).toEqual({});
  });
  it("retains own-user scope for ordinary users and does not add caller to an empty team", () => {
    expect(resolveAdminMonthReportScope({ id: "self", role: "user" }, {}, rows)).toEqual({ userIds: ["self"] });
    expect(resolveAdminMonthReportScope(leader, {}, [])).toEqual({ userIds: [] });
    expect(resolveAdminMonthReportScope(leader, { userId: "leader" }, [])).toEqual({ error: "无权查看该用户的报表" });
  });
  it("preserves query String conversions, blanks and numeric zero", () => {
    const admin = { role: "admin" };
    expect(resolveAdminMonthReportScope(admin, { userId: 0 }, rows)).toEqual({ userId: "0" });
    expect(resolveAdminMonthReportScope(admin, { teamId: 0 }, [{ id: 0, team_id: 0 }])).toEqual({ userIds: ["0"] });
    expect(resolveAdminMonthReportScope(admin, { userId: " first ", teamId: " team " }, rows)).toEqual({ userId: "first" });
    expect(resolveAdminMonthReportScope(admin, { userId: " ", teamId: " " }, rows)).toEqual({});
    expect(resolveAdminMonthReportScope(admin, null, rows)).toEqual({});
  });
  it("fetches profiles for monthly reports even for admins and single-user queries", async () => {
    expect(await getAdminMonthReportScope({ role: "admin" }, { userId: "first" })).toEqual({ userId: "first" });
    expect(h.fetch).toHaveBeenCalledTimes(1); expect(h.fetch).toHaveBeenCalledWith();
  });
  it("awaits profile fetch and propagates failure without widening the report", async () => {
    let release; h.fetch.mockReturnValue(new Promise(resolve => { release = resolve; })); let settled = false;
    const pending = getAdminMonthReportScope(leader, {}).then(value => { settled = true; return value; }); await Promise.resolve(); expect(settled).toBe(false); release(rows); expect(await pending).toEqual({ userIds: ["first", "second"] });
    const reason = Error("database unavailable"); h.fetch.mockRejectedValue(reason); await expect(getAdminMonthReportScope(null, {})).rejects.toBe(reason); await expect(getVisibleUserIds({ id: "self" })).rejects.toBe(reason);
  });
  it("keeps existing getter evaluation counts and coercion exception boundaries", () => {
    let teamReads = 0, conversions = 0; const team = { toString() { conversions++; return "team"; } };
    const profile = { id: "first", get team_id() { teamReads++; return team; } };
    expect(filterUserIdsByTeam([profile], "team")).toEqual(["first"]); expect(teamReads).toBe(1); expect(conversions).toBe(2);
    let userReads = 0, userConversions = 0; const query = { get userId() { userReads++; return { toString() { userConversions++; return "first"; } }; } };
    expect(resolveAdminMonthReportScope(null, query, rows)).toEqual({ userId: "first" }); expect(userReads).toBe(3); expect(userConversions).toBe(2);
    const reason = Error("conversion"); expect(() => filterUserIdsByTeam(rows, { toString() { throw reason; } })).toThrow(reason);
    expect(() => filterUserIdsByTeam([null], "")).toThrow(TypeError); expect(() => filterProfiles([null], new Set())).toThrow(TypeError);
  });
  it("grants parent leaders their whole subtree and keeps child leaders below their own team", () => {
    const teams = [
      { id: "root", parent_team_id: null },
      { id: "kk", parent_team_id: "root" },
      { id: "cw", parent_team_id: "root" },
      { id: "kk-child", parent_team_id: "kk" },
      { id: "other", parent_team_id: null },
    ];
    const profiles = [
      { id: "root-member", team_id: "root" },
      { id: "kk-member", team_id: "kk" },
      { id: "cw-member", team_id: "cw" },
      { id: "kk-child-member", team_id: "kk-child" },
      { id: "other-member", team_id: "other" },
    ];
    const rootLeader = { id: "root-leader", role: "leader", teamId: "root" };
    expect([...resolveVisibleUserIds(rootLeader, profiles, teams)]).toEqual(["root-member", "kk-member", "cw-member", "kk-child-member"]);
    expect([...resolveVisibleUserIds({ ...rootLeader, teamId: "kk" }, profiles, teams)]).toEqual(["kk-member", "kk-child-member"]);
    expect([...resolveVisibleUserIds(rootLeader, profiles)]).toEqual(["root-member"]);
    expect(filterUserIdsByTeam(profiles, "root", null, teams)).toEqual(["root-member", "kk-member", "cw-member", "kk-child-member"]);
    expect(filterUserIdsByTeam(profiles, "kk", null, teams)).toEqual(["kk-member", "kk-child-member"]);
  });
  it("applies descendant scope to leader report tabs and admin team filters", () => {
    const teams = [
      { id: "root", parent_team_id: null },
      { id: "kk", parent_team_id: "root" },
      { id: "cw", parent_team_id: "root" },
      { id: "other", parent_team_id: null },
    ];
    const profiles = [
      { id: "root-member", team_id: "root" },
      { id: "kk-member", team_id: "kk" },
      { id: "cw-member", team_id: "cw" },
      { id: "other-member", team_id: "other" },
    ];
    const rootLeader = { id: "root-leader", role: "leader", teamId: "root" };
    expect(resolveAdminMonthReportScope(rootLeader, {}, profiles, teams)).toEqual({ userIds: ["root-member", "kk-member", "cw-member"] });
    expect(resolveAdminMonthReportScope(rootLeader, { teamId: "kk" }, profiles, teams)).toEqual({ userIds: ["kk-member"] });
    expect(resolveAdminMonthReportScope(rootLeader, { teamId: "other" }, profiles, teams)).toEqual({ error: "无权查看该团队的报表" });
    expect(resolveAdminMonthReportScope({ ...rootLeader, teamId: "kk" }, { teamId: "root" }, profiles, teams)).toEqual({ error: "无权查看该团队的报表" });
    expect(resolveAdminMonthReportScope({ role: "admin" }, { teamId: "root" }, profiles, teams)).toEqual({ userIds: ["root-member", "kk-member", "cw-member"] });
  });
  it("loads teams only when hierarchy affects the visible scope", async () => {
    h.fetchTeams.mockResolvedValue([{ id: "team" }, { id: "child", parent_team_id: "team" }]);
    h.fetch.mockResolvedValue([...rows, { id: "child-member", team_id: "child" }]);
    expect([...await getVisibleUserIds(leader)]).toEqual(["first", "second", "child-member"]);
    expect(h.fetchTeams).toHaveBeenCalledTimes(1);
    h.fetchTeams.mockClear();
    expect(await getAdminMonthReportScope(leader, {})).toEqual({ userIds: ["first", "second", "child-member"] });
    expect(h.fetchTeams).toHaveBeenCalledTimes(1);
    h.fetchTeams.mockClear();
    expect(await getAdminMonthReportScope({ role: "admin" }, { userId: "first" })).toEqual({ userId: "first" });
    expect(h.fetchTeams).not.toHaveBeenCalled();
  });
});
