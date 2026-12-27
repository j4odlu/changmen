import { beforeEach, afterEach, it, expect, vi } from "vitest";
const h = vi.hoisted(() => ({ pool: null, query: vi.fn(), tx: vi.fn(), connect: vi.fn(), release: vi.fn(), ready: vi.fn() }));
vi.mock("./rds/common.js", () => ({ getPgPool: () => h.pool, _jsonb: (value, fallback) => JSON.stringify(value ?? fallback) }));
vi.mock("./pg_pool.js", () => ({ ensurePgPoolReady: h.ready }));
const load = () => import("./rds/profile_store.js");
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  h.query.mockReset().mockResolvedValue({ rows: [], rowCount: 1 });
  h.tx.mockReset().mockResolvedValue({ rows: [], rowCount: 1 });
  h.connect.mockReset().mockResolvedValue({ query: h.tx, release: h.release });
  h.ready.mockReset().mockResolvedValue(undefined);
  h.pool = { query: h.query, connect: h.connect };
  vi.spyOn(Date, "now").mockReturnValue(1800000000000);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it("preserves unavailable-storage reads and rejects confirmed writes", async () => {
  h.pool = null; const m = await load();
  expect(m.hasProfileMetadataStorage()).toBe(false);
  expect(await m.fetchProfiles()).toEqual([]); expect(await m.fetchProfileById("u")).toBeNull();
  expect(await m.fetchProfilesAdmin()).toEqual([]); expect(await m.fetchTeams()).toEqual([]);
  await expect(m.writeProfileAsync("u", {})).rejects.toThrow("数据库不可用，配置未保存");
  await expect(m.fetchLeaderboardUsers()).rejects.toThrow("数据库不可用");
  expect(h.ready).not.toHaveBeenCalled(); expect(h.query).not.toHaveBeenCalled();
});
it("preserves raw profile rows and best-effort read failures", async () => {
  const m = await load(), rows = [{ id: "u", preferences: { keep: 1 } }];
  h.query.mockResolvedValueOnce({ rows }); expect(await m.fetchProfiles()).toBe(rows);
  h.query.mockResolvedValueOnce({ rows }); expect(await m.fetchProfileById(42)).toBe(rows[0]);
  expect(h.query.mock.calls[1][1]).toEqual(["42"]);
  h.query.mockRejectedValueOnce(Error("offline")); expect(await m.fetchProfiles()).toEqual([]);
  expect(console.error).toHaveBeenCalledWith("[rds] fetchProfiles 失败:", "offline");
});
it("ignores caller timestamps and confirms exactly one profile update", async () => {
  const m = await load(); await m.writeProfileAsync("u", { preferences: { keep: 1 }, updated_at: 5 });
  expect(h.query.mock.calls[0][1]).toEqual(["u", '{"keep":1}', 1800000000000]);
  expect(h.query.mock.calls[0][0]).toContain("preferences = $2::jsonb, updated_at = $3");
  for (const rowCount of [0, 2, null, undefined]) {
    h.query.mockResolvedValueOnce({ rowCount });
    await expect(m.writeProfileAsync("u", { collect_config: {} })).rejects.toThrow("配置保存未确认");
  }
  const raw = Error("raw SQL"); h.query.mockRejectedValueOnce(raw);
  await expect(m.writeProfileAsync("u", { accounts: [] })).rejects.toBe(raw);
});
it("retains empty patches and fire-and-forget timing and failure logging", async () => {
  const m = await load(); expect(m.writeProfile("u", { updated_at: 1 })).toBeUndefined();
  expect(h.query).not.toHaveBeenCalled();
  h.query.mockRejectedValueOnce(Error("delayed")); expect(m.writeProfile("u", { accounts: [] })).toBeUndefined();
  expect(h.query).not.toHaveBeenCalled(); await flush();
  expect(h.query.mock.calls[0][1]).toEqual(["u", "[]", 1800000000000]);
  expect(console.warn).toHaveBeenCalledWith("[rds:profiles]", "delayed");
});
it("retains empty-account writes without adding persistence gates", async () => {
  const m = await load(); m.writeAccounts("u", []); await flush();
  expect(h.query.mock.calls[0][1]).toEqual(["u", "[]", 1800000000000]);
});
it("keeps login-owned metadata merging and two clock reads after profile lookup", async () => {
  const m = await load(); h.query.mockResolvedValueOnce({ rows: [{ id: "u" }] });
  Date.now.mockReturnValueOnce(10).mockReturnValueOnce(11);
  expect(await m.recordUserLoginMetadata("u", "ip")).toBe(true);
  expect(h.ready).toHaveBeenCalledTimes(1);
  expect(h.query.mock.calls[1][1]).toEqual(["u", '{"lastLoginIp":"ip","lastLoginAt":10}', 11]);
  expect(h.query.mock.calls[1][0]).toContain("jsonb_typeof(preferences)");
});
it("does not initialize storage for missing login profiles or presence", async () => {
  const m = await load(); expect(await m.recordUserLoginMetadata("missing", "ip")).toBe(false);
  expect(h.ready).not.toHaveBeenCalled();
  await m.persistUserPresence("u", 8, 9); expect(h.ready).not.toHaveBeenCalled();
  expect(h.query.mock.calls[1][1]).toEqual(["u", '{"lastActiveAt":8}', 9]);
  expect(h.query.mock.calls[1][0]).not.toContain(" < $4");
  await m.persistUserPresence("u", 8, 9, { onlyIfNewer: true });
  expect(h.query.mock.calls[2][1]).toEqual(["u", '{"lastActiveAt":8}', 9, 8]);
  expect(h.query.mock.calls[2][0]).toContain(" < $4");
});
it("retains insertion defaults and conflict behavior", async () => {
  const m = await load(); expect(await m.insertProfile("u", { accounts: [], created_at: 0, updated_at: "12" })).toBe(true);
  expect(h.query.mock.calls[0][1]).toEqual(["u", "", "[]", "{}", "{}", "{}", 1800000000000, 12]);
  expect(h.query.mock.calls[0][0]).toContain("ON CONFLICT (id) DO NOTHING");
  h.query.mockRejectedValueOnce(Error("insert")); expect(await m.insertProfile("u", {})).toBe(false);
});
it("retains deferred metadata merge and error swallowing", async () => {
  const m = await load(); h.query.mockRejectedValueOnce(Error("metadata"));
  expect(m.writeUserMetadata("u", null)).toBeUndefined(); expect(h.query).not.toHaveBeenCalled();
  await flush(); expect(h.query.mock.calls[0][1]).toEqual(["u", "{}", 1800000000000]);
  expect(console.warn).toHaveBeenCalledWith("[rds] writeUserMetadata:", "metadata");
});
it("retains rename transaction order and always releases the client", async () => {
  const m = await load(); expect(await m.updateUserName(12, "new")).toBe(true);
  expect(h.tx.mock.calls.map(([sql]) => sql)).toEqual(["BEGIN", "UPDATE users SET user_name = $2, updated_at = $3 WHERE id = $1", "UPDATE profiles SET user_name = $2, updated_at = $3 WHERE id = $1", "COMMIT"]);
  expect(h.tx.mock.calls[1][1]).toEqual(["12", "new", 1800000000000]); expect(h.release).toHaveBeenCalledTimes(1);
});
it.each([1, 2])("rolls back when rename update %i does not affect a row", async index => {
  const m = await load(); let call = 0;
  h.tx.mockImplementation(async () => ({ rowCount: call++ === index ? 0 : 1 }));
  expect(await m.updateUserName("u", "new")).toBe(false);
  expect(h.tx.mock.calls.at(-1)[0]).toBe("ROLLBACK"); expect(h.release).toHaveBeenCalledTimes(1);
});
it("keeps duplicate-name translation and original SQL error identity", async () => {
  const m = await load(); const duplicate = Object.assign(Error("duplicate"), { code: "23505" });
  h.tx.mockResolvedValueOnce({ rowCount: 1 }).mockRejectedValueOnce(duplicate);
  await expect(m.updateUserName("u", "new")).rejects.toMatchObject({ message: "用户名已存在", code: "DUPLICATE_USER_NAME" });
  const raw = Error("update"); h.tx.mockResolvedValueOnce({ rowCount: 1 }).mockRejectedValueOnce(raw);
  await expect(m.updateUserName("u", "new")).rejects.toBe(raw); expect(h.release).toHaveBeenCalledTimes(2);
});
it("keeps role validation, admin coercion, team clearing and leaderboard errors", async () => {
  const m = await load(); expect(await m.updateUserRole("u", "invalid")).toBe(false); expect(h.query).not.toHaveBeenCalled();
  expect(await m.updateUserRole("u", "admin")).toBe(true); expect(h.query.mock.calls[0][1]).toEqual(["u", "admin", true, 1800000000000]);
  await m.updateUserIsAdmin("u", "false"); expect(h.query.mock.calls[1][1][1]).toBe(true);
  await m.updateUserTeamId("u", ""); expect(h.query.mock.calls[2][1][1]).toBeNull();
  await expect(m.setUserLeaderboardExcluded("u", true)).rejects.toThrow("用户不存在");
  const raw = Error("leaderboard"); h.query.mockRejectedValueOnce(raw); await expect(m.fetchLeaderboardUsers()).rejects.toBe(raw);
});
it("persists team parent links and clears explicit roots", async () => {
  const m = await load();
  expect(await m.upsertTeam("kk", "KK", "kaxi")).toBe(true);
  expect(h.query.mock.calls[0][0]).toContain("parent_team_id = EXCLUDED.parent_team_id");
  expect(h.query.mock.calls[0][1]).toEqual(["kk", "KK", "kaxi", 1800000000000]);
  expect(await m.upsertTeam("kk", "KK", null)).toBe(true);
  expect(h.query.mock.calls[1][1][2]).toBeNull();
  h.query.mockRejectedValueOnce(Error("foreign key"));
  expect(await m.upsertTeam("bad", "Bad", "missing")).toBe(false);
  expect(console.warn).toHaveBeenCalledWith("[rds] upsertTeam:", "foreign key");
});
