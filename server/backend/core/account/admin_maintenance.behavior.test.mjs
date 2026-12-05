import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ shared: vi.fn(), duplicate: vi.fn() }));
vi.mock("@changmen/db/admin_maintenance.js", () => ({ readSharedVenueAccountRows: state.shared, readDuplicateOrderRows: state.duplicate }));
import { getAdminMaintenanceReport as report, listSharedVenueAccounts as shared, listDuplicateOrderIds as duplicates } from "./admin_maintenance.js";

const empty = () => ({ sameUser: { rows: [] }, crossUser: { rows: [] } });
const player = (fields = {}) => ({ key: "key", provider: "OB", user_name: "Alice", user_id: "u", player_id: 7, deleted: false, ...fields });
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(Date, "now").mockReturnValue(1234); state.shared.mockResolvedValue([]); state.duplicate.mockResolvedValue(empty()); });
afterEach(() => { vi.restoreAllMocks(); });

describe("maintenance report legacy diagnostic behavior", () => {
  it("keeps nullish shared row fallback and exact empty envelopes", async () => {
    for (const rows of [null, undefined, []]) { state.shared.mockResolvedValue(rows); expect(await shared()).toEqual({ generatedAt: 1234, total: 0, bothActive: 0, list: [] }); }
    expect(await duplicates()).toEqual({ generatedAt: 1234, sameUserTotal: 0, crossUserTotal: 0, byPair: {}, byDay: {}, sameUser: [], crossUser: [] });
  });
  it("groups by untrimmed String(key || empty) and retains first row metadata", async () => {
    state.shared.mockResolvedValue([player({ key: 0, provider: "first", venue_member_id: "first-id" }), player({ key: false, provider: "second", venue_member_id: "second-id", user_name: "Bob" }), player({ key: " key " })]);
    const result = await shared(), group = result.list.find(g => g.venueAccountKey === "");
    expect(result.total).toBe(2); expect(group).toMatchObject({ provider: "first", venueMemberId: "first-id", users: ["Alice", "Bob"], bothActive: true });
    expect(group.players.map(row => row.venueMemberId)).toEqual(["first-id", "second-id"]);
  });
  it("deduplicates user names, preserves player order and prioritizes both-active groups", async () => {
    state.shared.mockResolvedValue([player({ key: "inactive", user_name: "Aaron", deleted: true }), player({ key: "active", user_name: "Bob" }), player({ key: "active", user_name: "Alice" }), player({ key: "active", user_name: "Bob" })]);
    const result = await shared();
    expect(result.list.map(g => g.venueAccountKey)).toEqual(["active", "inactive"]);
    expect(result.bothActive).toBe(1); expect(result.list[0].users).toEqual(["Alice", "Bob"]);
    expect(result.list[0].players.map(row => row.userName)).toEqual(["Bob", "Alice", "Bob"]);
  });
  it("keeps field coercions, raw deleted timestamp and trimmed venue account name", async () => {
    state.shared.mockResolvedValue([player({ player_id: "2.5", user_id: 0, deleted: "false", created_at: "bad", deleted_at: "bad", order_count: "Infinity", venue_account_name: " name ", token: "omit" })]);
    const row = (await shared()).list[0].players[0];
    expect(row).toMatchObject({ playerId: 2.5, userId: "", deleted: true, createdAt: 0, deletedAt: NaN, orderCount: Infinity, venueAccountName: "name" });
    expect(row).not.toHaveProperty("token");
    expect(Object.keys(row)).toEqual(["playerId", "userId", "userName", "platformName", "playerName", "venueMemberId", "venueAccountName", "deleted", "createdAt", "deletedAt", "orderCount"]);
  });
  it("keeps the three shared-account suggestion branches", async () => {
    state.shared.mockResolvedValue([player(), player({ user_name: "Bob", deleted: true })]);
    expect((await shared()).list[0].suggestion).toContain("现仅 Alice 活跃");
    state.shared.mockResolvedValue([player(), player({ user_name: "Bob" })]);
    expect((await shared()).list[0].suggestion).toContain("两边都还活跃");
    state.shared.mockResolvedValue([player({ deleted: true })]);
    expect((await shared()).list[0].suggestion).toContain("当前无活跃占用");
  });
  it("uses Shanghai calendar dates and raw aggregate count rather than IDs length", async () => {
    const stamp = Date.parse("2026-10-01T16:30:00Z");
    state.duplicate.mockResolvedValue({ sameUser: { rows: [{ oid: " Order ", user_id: "u", user_name: "", n: "9", min_at: stamp, ids: ["7", "bad"], player_ids: [8], providers: ["RAY"], statuses: ["Reject"], moneys: ["2.5"] }] }, crossUser: { rows: [] } });
    const group = (await duplicates()).sameUser[0];
    expect(group).toMatchObject({ orderId: " Order ", users: ["u"], userIds: ["u"], count: 9, day: "2026-10-02", createAt: stamp });
    expect(group.rows).toEqual([{ id: 7, userId: "u", userName: "", playerId: 8, provider: "RAY", status: "Reject", money: 2.5 }, { id: 0, userId: "u", userName: "", playerId: 0, provider: "", status: "", money: 0 }]);
  });
  it("preserves cross-user names order and deduplicates only the user ID list", async () => {
    state.duplicate.mockResolvedValue({ sameUser: { rows: [] }, crossUser: { rows: [{ oid: "x", names: ["Bob", "Alice", "Bob", null], user_ids: ["u", "u", null], user_names: ["per-row"], ids: [1, 2, 3], n: 3, min_at: 0 }] } });
    const result = await duplicates(), group = result.crossUser[0];
    expect(group.users).toEqual(["Bob", "Alice", "Bob", "null"]); expect(group.userIds).toEqual(["u", "null"]);
    expect(group.rows.map(row => row.userId)).toEqual(["u", "u", ""]); expect(group.rows[0].userName).toBe("per-row");
    expect(result.byPair).toEqual({ "Bob + Alice + Bob + null": 1 }); expect(result.byDay).toEqual({ unknown: 1 });
  });
  it("counts same/cross diagnostic groups per pair and day without sorting group arrays", async () => {
    state.duplicate.mockResolvedValue({ sameUser: { rows: [{ oid: "z", min_at: 0 }, { oid: "a", min_at: 0 }] }, crossUser: { rows: [{ oid: "b", names: ["A", "B"], min_at: 0 }, { oid: "c", names: ["A", "B"], min_at: 0 }] } });
    const result = await duplicates();
    expect(result.sameUser.map(row => row.orderId)).toEqual(["z", "a"]); expect(result.byPair).toEqual({ "A + B": 2 }); expect(result.byDay).toEqual({ unknown: 4 });
  });
  it("returns fresh reports and leaves frozen database rows unchanged", async () => {
    const input = Object.freeze(player()), rows = Object.freeze([input]); state.shared.mockResolvedValue(rows);
    const one = await shared(), two = await shared();
    expect(one.list).not.toBe(two.list); expect(one.list[0].players[0]).not.toBe(input); expect(input).toEqual(player());
  });
  it("starts both report reads concurrently and retains summary tip ordering", async () => {
    let release;
    state.shared.mockReturnValue(new Promise(resolve => { release = resolve; }));
    state.duplicate.mockResolvedValue({ sameUser: { rows: [{ oid: "same" }] }, crossUser: { rows: [{ oid: "cross", names: ["A", "B"] }] } });
    const pending = report();
    expect(state.shared).toHaveBeenCalledTimes(1); expect(state.duplicate).toHaveBeenCalledTimes(1);
    release([player(), player({ user_name: "Bob" })]);
    const result = await pending;
    expect(result.generatedAt).toBe(1234); expect(result.tips).toHaveLength(4);
    expect(result.tips[0]).toContain("同时活跃占用"); expect(result.tips[1]).toContain("跨用户 order_id 重复"); expect(result.tips[2]).toContain("同用户 order_id 重复"); expect(result.tips[3]).toContain("含已删 venue_account_key 互斥");
  });
  it("preserves read failures and malformed row exceptions without empty-success fallback", async () => {
    const error = Error("database fixture"); state.shared.mockRejectedValue(error);
    await expect(shared()).rejects.toBe(error); await expect(report()).rejects.toBe(error);
    state.shared.mockResolvedValue({}); await expect(shared()).rejects.toThrow(TypeError);
    state.shared.mockResolvedValue([null]); await expect(shared()).rejects.toThrow(TypeError);
    state.duplicate.mockResolvedValue(null); await expect(duplicates()).rejects.toThrow(TypeError);
    state.duplicate.mockResolvedValue({ sameUser: {}, crossUser: { rows: [{ min_at: Infinity }] } }); await expect(duplicates()).rejects.toThrow(RangeError);
  });
  it("retains plain-object bucket behavior for inherited pair property names", async () => {
    state.duplicate.mockResolvedValue({ sameUser: { rows: [] }, crossUser: { rows: [{ names: ["constructor"] }] } });
    const result = await duplicates();
    expect(Object.getPrototypeOf(result.byPair)).toBe(Object.prototype);
    expect(result.byPair.constructor).toBe(Object.prototype.constructor + 1);
  });
});
