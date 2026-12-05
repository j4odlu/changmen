import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchLeaderboardUsers: state.fetch, setUserLeaderboardExcluded: state.save }));
import { getAdminLeaderboardUsers as list, setAdminLeaderboardExcluded as save } from "./admin_leaderboard.js";
import { isExcludedFromLeaderboard as excluded } from "./leaderboard_policy.js";
const admin = { role: "admin" };
beforeEach(() => { vi.resetAllMocks(); state.fetch.mockResolvedValue([]); state.save.mockImplementation(async (id, value) => ({ id, leaderboard_excluded: value })); });

describe("leaderboard policy and management legacy behavior", () => {
  it("gives explicit boolean exclusion priority over administrator defaults", () => {
    for (const value of [true, false]) for (const profile of [{}, admin, { is_admin: 1 }, { role: "leader" }]) expect(excluded({ ...profile, leaderboard_excluded: value })).toBe(value);
    for (const value of [undefined, null, 0, 1, "true", "false", [], {}]) {
      expect(excluded({ role: "admin", leaderboard_excluded: value })).toBe(true);
      expect(excluded({ role: "user", leaderboard_excluded: value })).toBe(false);
    }
  });
  it("keeps exact shared admin markers without trimming or truthiness coercion", async () => {
    for (const caller of [{ role: "admin" }, { isAdmin: true }, { is_admin: true }, { isAdmin: 1 }, { is_admin: 1 }]) expect(await list(caller)).toEqual([]);
    for (const caller of [null, undefined, { role: "Admin" }, { role: " admin " }, { role: "leader" }, { is_admin: "1" }, { isAdmin: "true" }]) await expect(list(caller)).rejects.toMatchObject({ code: "FORBIDDEN", message: "无管理员权限" });
  });
  it("checks authorization before reading any request body or database data", async () => {
    const body = new Proxy({}, { get() { throw Error("must not read body"); } });
    await expect(save(body, null)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(save(null, { role: "user" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.fetch).not.toHaveBeenCalled(); expect(state.save).not.toHaveBeenCalled();
  });
  it("validates userId before exclusion and only trims when selecting the user", async () => {
    const body = { userId: " ", get excluded() { throw Error("must not read"); } };
    await expect(save(body, admin)).rejects.toThrow("请选择用户");
    for (const userId of [undefined, null, 0, 1, [], {}, "", " \t"]) await expect(save({ userId, excluded: true }, admin)).rejects.toThrow("请选择用户");
    await save({ userId: "  Mixed-Case  ", excluded: true }, admin);
    expect(state.save).toHaveBeenCalledExactlyOnceWith("Mixed-Case", true);
  });
  it("accepts exactly the eight existing form boolean values", async () => {
    for (const value of [true, false, "true", "false", 1, 0, "1", "0"]) {
      const expected = [true, "true", 1, "1"].includes(value);
      expect((await save({ userId: "u", excluded: value }, admin)).excluded).toBe(expected);
      expect(state.save).toHaveBeenLastCalledWith("u", expected);
    }
  });
  it("rejects malformed boolean values without implicit conversion or DB writes", async () => {
    for (const value of [undefined, null, "TRUE", "False", " true ", " 1", "", 2, NaN, [], {}, new Boolean(false)]) await expect(save({ userId: "u", excluded: value }, admin)).rejects.toThrow("排除状态必须为布尔值");
    expect(state.save).not.toHaveBeenCalled();
  });
  it("keeps list order, exact field order and raw String fallback behavior", async () => {
    state.fetch.mockResolvedValue([{ id: null, user_name: 0, secret: "omit" }, { id: undefined, user_name: " padded ", role: "admin", leaderboard_excluded: false }, { id: 7, user_name: {}, isAdmin: 1 }]);
    const rows = await list(admin);
    expect(rows).toEqual([{ userId: "null", userName: "", isAdmin: false, excluded: false }, { userId: "undefined", userName: " padded ", isAdmin: true, excluded: false }, { userId: "7", userName: "[object Object]", isAdmin: true, excluded: true }]);
    expect(Object.keys(rows[0])).toEqual(["userId", "userName", "isAdmin", "excluded"]);
  });
  it("projects fresh rows without mutating database snapshots", async () => {
    const row = Object.freeze({ id: "u", user_name: "user", leaderboard_excluded: true });
    const rows = Object.freeze([row]); state.fetch.mockResolvedValue(rows); state.save.mockResolvedValue(row);
    const read = await list(admin), written = await save({ userId: "u", excluded: true }, admin);
    expect(read).not.toBe(rows); expect(read[0]).not.toBe(row); expect(written).not.toBe(row);
    expect(row).toEqual({ id: "u", user_name: "user", leaderboard_excluded: true });
  });
  it("uses the database-returned exclusion rather than the requested value", async () => {
    state.save.mockResolvedValue({ id: "different", user_name: "db-row", role: "admin", leaderboard_excluded: false });
    expect(await save({ userId: "requested", excluded: true }, admin)).toEqual({ userId: "different", userName: "db-row", isAdmin: true, excluded: false });
  });
  it("propagates original DB errors and does not substitute missing rows or lists", async () => {
    const error = Error("database fixture");
    state.fetch.mockRejectedValue(error); await expect(list(admin)).rejects.toBe(error);
    state.save.mockRejectedValue(error); await expect(save({ userId: "u", excluded: true }, admin)).rejects.toBe(error);
    for (const value of [null, undefined, {}]) { state.fetch.mockResolvedValue(value); await expect(list(admin)).rejects.toThrow(TypeError); }
    state.save.mockResolvedValue(null); await expect(save({ userId: "u", excluded: true }, admin)).rejects.toThrow(TypeError);
    await expect(save(null, admin)).rejects.toThrow(TypeError);
  });
  it("preserves repeated userId and excluded property reads in their original order", async () => {
    const trace = [], body = { get userId() { trace.push("userId"); return " u "; }, get excluded() { trace.push("excluded"); return true; } };
    await save(body, admin);
    expect(trace).toEqual(["userId", "userId", "excluded", "excluded", "userId"]);
  });
  it("reads an explicit policy twice and never inspects admin markers on that branch", () => {
    const trace = [], profile = { get leaderboard_excluded() { trace.push("excluded"); return false; }, get role() { throw Error("must not inspect admin"); } };
    expect(excluded(profile)).toBe(false); expect(trace).toEqual(["excluded", "excluded"]);
    expect(() => excluded(null)).toThrow(TypeError);
    expect(() => excluded(undefined)).toThrow(TypeError);
  });
});
