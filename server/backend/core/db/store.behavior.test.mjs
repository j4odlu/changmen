import { beforeEach, expect, it, vi } from "vitest";

const ports = vi.hoisted(() => ({
  writeProfileAsync: vi.fn(), fetchProfileById: vi.fn(), fetchProfiles: vi.fn(),
  fetchAccountRecordsByOwner: vi.fn(), fetchAccountRecordsByOwnerStrict: vi.fn(),
  saveAccountRecordsForOwner: vi.fn(),
}));
const snapshot = vi.hoisted(() => ({ load: vi.fn(), generation: 0, version: "v1", loadedAt: 0, invalidations: 0 }));
vi.mock("@changmen/db", () => ports);
vi.mock("@changmen/db/client_match_snapshot.js", () => ({
  loadClientMatchSnapshot: snapshot.load,
  invalidateClientMatchSnapshot: () => { snapshot.generation++; snapshot.invalidations++; },
  getClientMatchSnapshotStats: () => ({ generation: snapshot.generation, version: snapshot.version, loadedAt: snapshot.loadedAt }),
}));
let store;
beforeEach(async () => {
  vi.resetModules();
  for (const port of Object.values(ports)) port.mockReset();
  ports.fetchProfiles.mockResolvedValue([]);
  ports.fetchProfileById.mockResolvedValue(null);
  ports.fetchAccountRecordsByOwner.mockResolvedValue([]);
  ports.fetchAccountRecordsByOwnerStrict.mockResolvedValue([]);
  ports.saveAccountRecordsForOwner.mockImplementation(async (_uid, records) => records.length);
  snapshot.load.mockReset().mockResolvedValue(null);
  Object.assign(snapshot, { generation: 0, version: "v1", loadedAt: 0, invalidations: 0 });
  store = await import("./store.js");
});

it("keeps raw profile rows and normalizes BetTarget on the original settings object", async () => {
  const settings = { BetTarget: "false" }, row = { id: 7, user_name: "alice", is_admin: "0", betting_config: settings };
  ports.fetchProfileById.mockResolvedValue(row);
  const profile = await store.loadProfileById(7);
  expect(profile).toEqual({ id: "7", userName: "alice", isAdmin: true, role: "admin", teamId: null, setting: { BetTarget: false } });
  expect(profile.setting).toBe(settings);
  expect(store.listProfileRows()[0]).toBe(row);
  expect(store.getProfileByName("Alice")).toBeNull();
  expect(store.getProfileByName("alice").setting).toBe(settings);
});

it.each(["broken", "", undefined])("retains the existing JSON settings fallback for %s", async betting_config => {
  ports.fetchProfileById.mockResolvedValue({ id: "u", betting_config });
  expect((await store.loadProfileById("u")).setting).toEqual({});
});

it("retains parsed-null projection failure and the already loaded raw cache row", async () => {
  const row = { id: "u", betting_config: "null" };
  ports.fetchProfileById.mockResolvedValue(row);
  await expect(store.loadProfileById("u")).rejects.toBeInstanceOf(TypeError);
  expect(store.listProfileRows()[0]).toBe(row);
});

it("upserts only the existing fields, preserves metadata and uses the original fallback rules", async () => {
  ports.fetchProfileById.mockResolvedValue({ id: "u", user_name: "old", role: "leader", is_admin: false, team_id: "t", created_at: 4, preferences: { saved: 1 } });
  await store.loadProfileById("u");
  store.upsertProfile({ id: "u", userName: "", user_name: "next", preferences: null, created_at: 0, role: "admin", accounts: [] });
  expect(store.getProfileById("u")).toMatchObject({ userName: "next", role: "leader", isAdmin: false, teamId: "t" });
  expect(store.listProfileRows()[0]).toMatchObject({ created_at: 4, preferences: { saved: 1 }, accounts: [] });
  expect(ports.writeProfileAsync).not.toHaveBeenCalled();
});

it("missing profile reload retains an older cached profile", async () => {
  store.upsertProfile({ id: "u", userName: "old" });
  expect(await store.loadProfileById("u")).toBeNull();
  expect(store.getProfileById("u").userName).toBe("old");
});

it("empty profile discovery does not clear existing profiles or reload accounts", async () => {
  store.upsertProfile({ id: "u", userName: "old" });
  await store.pullProfilesFromDb();
  expect(store.listProfiles()).toHaveLength(1);
  expect(ports.fetchProfileById).not.toHaveBeenCalled();
  expect(ports.fetchAccountRecordsByOwner).not.toHaveBeenCalled();
});

it("profile discovery reloads accounts for all cached users, including users absent from discovery", async () => {
  store.upsertProfile({ id: "old" });
  ports.fetchProfiles.mockResolvedValue([{ id: "new" }]);
  ports.fetchProfileById.mockResolvedValue({ id: "new" });
  await store.pullProfilesFromDb();
  expect(ports.fetchAccountRecordsByOwner.mock.calls.map(args => args[0]).sort()).toEqual(["new", "old"]);
});

it("non-throwing profile writes publish even if the existing port returns false", async () => {
  ports.writeProfileAsync.mockResolvedValue(false);
  const result = await store.updateProfileSetting(7, { BetTarget: "true" });
  expect(ports.writeProfileAsync).toHaveBeenCalledWith(7, { betting_config: { BetTarget: true } });
  expect(result.setting.BetTarget).toBe(true);
});

it("keeps configuration JSON primitives, invalid JSON fallback and preference stringification", async () => {
  await store.setUserSetting("u", "CollectConfig", "false");
  expect(store.getUserSetting("u", "CollectConfig")).toBeNull();
  await store.setUserSetting("u", "CollectConfig", '"raw"');
  expect(store.getUserSetting("u", "CollectConfig")).toBe("raw");
  await store.setUserSetting("u", "USERCONFIG", "broken");
  expect(store.getUserSetting("u", "USERCONFIG")).toBeNull();
  await store.setUserSetting("u", "custom", { value: 1 });
  expect(store.getUserSetting("u", "custom")).toBe("[object Object]");
  expect(store.countUserSettings()).toBe(0);
});

it("equal account replacement skips persistence and returns a normalized list without replacing cached row identity", async () => {
  const original = { accountId: 7, provider: "OB", token: "saved" };
  await store.replaceAccountsForUser("u", [original]);
  ports.saveAccountRecordsForOwner.mockClear();
  const incoming = { ...original }, result = await store.replaceAccountsForUser("u", [incoming]);
  expect(result[0]).toBe(incoming);
  expect(store.listAccountsForUser("u")[0]).toBe(original);
  expect(ports.saveAccountRecordsForOwner).not.toHaveBeenCalled();
});

it("failed full replacement retains cached accounts and propagates the same error", async () => {
  await store.replaceAccountsForUser("u", [{ accountId: 7, token: "old" }]);
  const error = new Error("commit failed");
  ports.saveAccountRecordsForOwner.mockRejectedValueOnce(error);
  await expect(store.replaceAccountsForUser("u", [{ accountId: 7, token: "new" }])).rejects.toBe(error);
  expect(store.listAccountsForUser("u")[0].token).toBe("old");
});

it("transaction callback receives the locked snapshot unchanged and publishes only the port result", async () => {
  const locked = { existing: [{ accountId: 7 }], players: [{ id: 7 }] }, committed = [{ accountId: 7, token: "committed" }];
  const prepare = vi.fn(async value => { expect(value).toBe(locked); return [{ accountId: 7, provider: "Polymarket", multiply: 8 }]; });
  ports.saveAccountRecordsForOwner.mockImplementationOnce(async (uid, records, options) => {
    expect(uid).toBe("7"); expect(records).toEqual([7]);
    expect((await options.replaceWith(locked))[0].multiply).toBe(1);
    expect(options.skipUnchanged([{ accountId: 7 }], [{ accountId: 7 }])).toBe(true);
    return committed;
  });
  const result = await store.saveAccountsTransactionForUser(7, [7], prepare);
  expect(result[0]).toBe(committed[0]); expect(prepare).toHaveBeenCalledOnce();
});

it("partial mutation retains the non-pruning transaction and JSON comparison semantics", async () => {
  ports.saveAccountRecordsForOwner.mockImplementationOnce(async (_uid, records, options) => {
    expect(records).toEqual([{ accountId: "7" }]); expect(options.prune).toBe(false);
    expect(options.skipUnchanged([{ accountId: 7, a: 1 }], [{ a: 1, accountId: 7 }])).toBe(false);
    return options.replaceWith({ existing: [{ accountId: 7 }], players: [] });
  });
  expect(await store.mutateAccountsForUser("u", ["7"], ({ existing }) => existing)).toEqual([{ accountId: 7 }]);
});

it("cached preparation avoids both RDS readers and never persists from a read", async () => {
  await store.replaceAccountsForUser("u", [{ accountId: 7 }]);
  ports.saveAccountRecordsForOwner.mockClear();
  expect(await store.prepareAccountsForSave("u")).toEqual([{ accountId: 7 }]);
  expect(await store.refreshAccountsFromRdsIfEmpty("u")).toEqual([{ accountId: 7 }]);
  expect(ports.fetchAccountRecordsByOwner).not.toHaveBeenCalled();
  expect(ports.fetchAccountRecordsByOwnerStrict).not.toHaveBeenCalled();
  expect(ports.saveAccountRecordsForOwner).not.toHaveBeenCalled();
  expect(store.countAccounts()).toBe(1);
});

it("retries a generation-stale snapshot without exposing it", async () => {
  snapshot.load.mockImplementationOnce(async () => { snapshot.generation++; return { rows: [{ id: 1 }] }; })
    .mockResolvedValueOnce({ rows: [{ id: 2 }] });
  expect((await store.loadClientMatchesFromDb()).map(row => row.ID)).toEqual([2]);
  expect(snapshot.load).toHaveBeenCalledTimes(2);
});

it("preserves nested match references, raw fields, timestamp normalization and chronological sorting", async () => {
  const bets = [], matchs = { RAY: "one" }, reverse = ["RAY"], sport = [];
  snapshot.load.mockResolvedValue({ rows: [{ id: "2", title: 7, start_time: "1700000000", bets, matchs, reverse, pm_sport: sport, home_gb_team_id: 0 }, { id: 1, start_time: 1 }] });
  const rows = await store.loadClientMatchesFromDb();
  expect(rows.map(row => row.ID)).toEqual([1, 2]);
  expect(rows[1]).toMatchObject({ Title: 7, StartTime: 1700000000000, HomeGbTeamId: 0 });
  expect(rows[1].Bets).toBe(bets); expect(rows[1].Matchs).toBe(matchs);
  expect(rows[1].Reverse).toBe(reverse); expect(rows[1].PmSport).toBe(sport);
  expect(store.getClientMatches()[1]).toBe(rows[1]);
});

it("duplicate numeric match IDs retain the last row, including NaN keys", async () => {
  snapshot.load.mockResolvedValue({ rows: [{ id: "bad", title: "first" }, { id: "bad2", title: "last" }, { id: "1", title: "old" }, { id: 1, title: "new" }] });
  expect((await store.loadClientMatchesFromDb()).map(row => row.Title)).toEqual(["last", "new"]);
});

it("only finite manual removal invalidates the shared snapshot, even when no row matches", async () => {
  store.removeClientMatchFromMemory("bad"); expect(snapshot.invalidations).toBe(0);
  store.removeClientMatchFromMemory(999); expect(snapshot.invalidations).toBe(1);
  snapshot.load.mockResolvedValue({ rows: [{ id: 7 }] }); await store.loadClientMatchesFromDb();
  store.removeClientMatchFromMemory("7"); expect(store.getClientMatches()).toBeNull();
  expect(snapshot.invalidations).toBe(2);
});

it("confirmed empty snapshot clears prior rows while an unavailable snapshot retains them", async () => {
  snapshot.load.mockResolvedValueOnce({ rows: [{ id: 7 }] }).mockResolvedValueOnce(null).mockResolvedValueOnce({ rows: [] });
  const first = await store.loadClientMatchesFromDb();
  expect((await store.loadClientMatchesFromDb())[0]).toBe(first[0]);
  expect(await store.loadClientMatchesFromDb()).toBeNull();
  await expect(store.loadClientMatchesFromDb()).rejects.toThrow("赛事列表暂不可用");
});

it("diagnostics retain cache counts, snapshot version and existing JSON character-count behavior", async () => {
  store.upsertProfile({ id: "u" }); await store.replaceAccountsForUser("u", [{ accountId: 7 }]);
  snapshot.load.mockResolvedValue({ rows: [{ id: 7, title: "中文" }] }); await store.loadClientMatchesFromDb();
  const stats = store.getMemoryCacheStats();
  expect(stats).toMatchObject({ profiles: 1, accountsCache: 1, clientMatches: 1, clientMatchesCacheKey: "v1", clientMatchesCacheAgeMs: 0 });
  expect(stats.approxJsonBytes.clientMatches).toBe(JSON.stringify(store.getClientMatches()).length);
});
