import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => Object.fromEntries(["fetchTagPlatforms", "upsertTagPlatformByName", "fetchPlayerByVenueAccountKeyStrict", "findVenueAccountKeyConflictStrict", "fetchPlayerByProviderAndVenueMemberId", "fetchPlayerByPlatformAndName", "fetchPlayerByPlatformNameAndPlayerName", "resurrectPlayerRow", "insertPlayerRow", "fetchPlayerById", "updatePlayerBalanceRow", "debitPlayerBalanceRow", "creditPlayerBalanceRow", "rechargePlayerBalanceWithMoneyLogRow", "claimCreditPfPendingOrderRow", "adjustPfSellProceedsAfterFeeRow", "updatePlayerDisplayName", "batchUpdatePlayerDisplayNames", "insertUserLogRow", "softDeletePlayerRow", "deleteMoneyLogsByPlayer", "fetchMoneyLogsByPlayer", "fetchMoneyLogById", "upsertMoneyLog", "deleteMoneyLogById", "migratePlayersJsonToRds", "softDeletePlayersNotInList"].map(name => [name, vi.fn()])));
const host = vi.hoisted(() => ({ seed: vi.fn(), presence: vi.fn() }));
vi.mock("@changmen/db", () => db);
vi.mock("../esport-api/store.js", () => ({ default: { ensureSeed: host.seed } }));
vi.mock("./user_presence.js", () => ({ migrateLegacySessionsJsonToRds: host.presence }));
let service;
const player = fields => ({ id: 7, playerId: 7, ownerUserId: "u", playerName: "name", platformId: 1, provider: "OB", venueMemberId: "m", ...fields });
const create = () => service.createTagPlatform(" OB label ", " name ", " u ", { provider: " OB ", venueMemberId: " m " });
beforeEach(async () => {
  vi.resetModules(); for (const fn of [...Object.values(db), ...Object.values(host)]) fn.mockReset();
  db.upsertTagPlatformByName.mockResolvedValue({ id: 1, name: "OB label" }); db.insertPlayerRow.mockResolvedValue(player());
  db.fetchMoneyLogsByPlayer.mockResolvedValue([]); db.fetchTagPlatforms.mockResolvedValue([]); db.migratePlayersJsonToRds.mockResolvedValue({ ok: true });
  vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(Date, "now").mockReturnValue(1700000000000);
  await import("./user_presence.js");
  service = await import("./account_store.js");
});
afterEach(() => vi.restoreAllMocks());
describe("account store existing business boundaries", () => {
  it("normalizes and sorts tag projections without sorting the source", async () => {
    const rows = [{ id: "2", name: 7 }, { id: 1, name: "A" }]; db.fetchTagPlatforms.mockResolvedValue(rows);
    expect(await service.listTagPlatforms()).toEqual([{ ID: 1, Name: "A" }, { ID: 2, Name: "7" }]); expect(rows[0].id).toBe("2");
  });
  it("returns null for missing label, owner or both player identities before database reads", async () => {
    for (const args of [["", "n", "u"], ["P", "n", ""], ["P", "", "u"]]) expect(await service.createTagPlatform(...args)).toBeNull(); expect(db.upsertTagPlatformByName).not.toHaveBeenCalled();
  });
  it("rejects member IDs without provider before creating a platform", async () => {
    await expect(service.createTagPlatform("P", "n", "u", { venueMemberId: "m" })).rejects.toThrow("CreateTagPlatform 需要 provider 与 venueMemberId 配套"); expect(db.upsertTagPlatformByName).not.toHaveBeenCalled();
  });
  it("reuses own active holder before fallback reads or writes", async () => {
    db.fetchPlayerByVenueAccountKeyStrict.mockResolvedValue(player()); expect(await create()).toMatchObject({ playerId: 7, platformName: "OB label", provider: "OB", venueMemberId: "m" }); expect(db.fetchPlayerByVenueAccountKeyStrict).toHaveBeenCalledWith("ob:member:m"); expect(db.insertPlayerRow).not.toHaveBeenCalled(); expect(db.fetchPlayerByProviderAndVenueMemberId).not.toHaveBeenCalled();
  });
  it("keeps truthy deletion resurrection and falsy zero deletion behavior", async () => {
    for (const deletedAt of [0, 1]) { db.resurrectPlayerRow.mockClear().mockResolvedValue(player({ playerName: "revived" })); db.fetchPlayerByVenueAccountKeyStrict.mockResolvedValue(player({ deletedAt })); await create(); expect(db.resurrectPlayerRow).toHaveBeenCalledTimes(deletedAt ? 1 : 0); }
    expect(db.resurrectPlayerRow).toHaveBeenCalledWith(7, "u", { platformId: 1, platformName: "OB label", playerName: "name", provider: "OB", venueMemberId: "m" });
  });
  it("rejects foreign holders with the original conflict type and fallback details", async () => {
    db.fetchPlayerByVenueAccountKeyStrict.mockResolvedValue(player({ ownerUserId: "other", deletedAt: 0 }));
    await expect(create()).rejects.toMatchObject({ name: "VenueAccountKeyConflictError", details: { id: 7, ownerUserId: "other", deletedAt: 0, deleted: true } }); expect(db.insertPlayerRow).not.toHaveBeenCalled();
  });
  it("aborts both strict occupation read failures before account writes", async () => {
    for (const port of ["fetchPlayerByVenueAccountKeyStrict", "findVenueAccountKeyConflictStrict"]) {
      db.fetchPlayerByVenueAccountKeyStrict.mockReset().mockResolvedValue(player({ ownerUserId: "other" })); db[port].mockRejectedValue(Error("read failed"));
      await expect(create()).rejects.toThrow("场馆账号占用检查失败，请稍后重试（已阻止添加）");
    }
    expect(db.insertPlayerRow).not.toHaveBeenCalled(); expect(db.resurrectPlayerRow).not.toHaveBeenCalled();
  });
  it("prefers exact provider/member lookup over both name lookups", async () => {
    db.fetchPlayerByProviderAndVenueMemberId.mockResolvedValue(player()); await create(); expect(db.fetchPlayerByProviderAndVenueMemberId).toHaveBeenCalledWith("OB", "m", "u", { includeDeleted: true }); expect(db.fetchPlayerByPlatformAndName).not.toHaveBeenCalled();
  });
  it("does not reuse a same-name player with a different venue member identity", async () => {
    db.fetchPlayerByPlatformAndName.mockResolvedValue(player({ venueMemberId: "other", deletedAt: 1 })); await create(); expect(db.insertPlayerRow).toHaveBeenCalledWith({ platformId: 1, platformName: "OB label", playerName: "name", ownerUserId: "u", provider: "OB", venueMemberId: "m" }); expect(db.resurrectPlayerRow).not.toHaveBeenCalled();
  });
  it("recovers an insertion race through the same identity lookup", async () => {
    db.fetchPlayerByProviderAndVenueMemberId.mockResolvedValueOnce(null).mockResolvedValueOnce(player()); db.insertPlayerRow.mockResolvedValue(null);
    expect(await create()).toMatchObject({ playerId: 7 }); expect(db.fetchPlayerByProviderAndVenueMemberId).toHaveBeenCalledTimes(2);
  });
  it("retains failed resurrection and failed insertion errors", async () => {
    db.fetchPlayerByVenueAccountKeyStrict.mockResolvedValueOnce(player({ deletedAt: 1 })); db.resurrectPlayerRow.mockResolvedValue(null); await expect(create()).rejects.toThrow("CreateTagPlatform 复活已删账号失败"); db.insertPlayerRow.mockResolvedValue(null); await expect(create()).rejects.toThrow("CreateTagPlatform 写入 players 失败");
  });
  it("projects player display fields while retaining raw values and nullish owner fallback", async () => {
    const marker = {}; db.fetchPlayerById.mockResolvedValue({ id: "7", ownerUserId: 0, credit: marker, totalBalance: "8", token: "hidden" }); expect(await service.getPlayer("7")).toMatchObject({ id: "7", ownerUserId: 0, credit: marker, totalBalance: "8" }); expect(Object.hasOwn(await service.getPlayer("7"), "token")).toBe(false); db.fetchPlayerById.mockResolvedValue(null); expect(await service.getPlayer(7)).toBeNull();
  });
  it("forwards financial transactions, display writes, logs and pruning without mutation", async () => {
    const marker = {}, result = {};
    for (const [name, port, args] of [["updatePlayerBalance", "updatePlayerBalanceRow", ["7", "8", "u"]], ["debitPlayerBalance", "debitPlayerBalanceRow", [7, -1, "u"]], ["creditPlayerBalance", "creditPlayerBalanceRow", [7, marker, "u"]], ["rechargePlayerBalanceWithMoneyLog", "rechargePlayerBalanceWithMoneyLogRow", [marker]], ["claimCreditPfPendingOrder", "claimCreditPfPendingOrderRow", [7, " o ", "u"]], ["adjustPfSellProceedsAfterFee", "adjustPfSellProceedsAfterFeeRow", [7, "u", marker]], ["syncPlayerDisplayName", "updatePlayerDisplayName", [7, " P ", "u"]], ["saveUserLog", "insertUserLogRow", ["u", " title ", marker]], ["deleteMoneyLog", "deleteMoneyLogById", ["7", "u"]], ["prunePlayersNotInList", "softDeletePlayersNotInList", ["u", marker]]]) { db[port].mockResolvedValue(result); expect(await service[name](...args)).toBe(result); expect(db[port]).toHaveBeenCalledWith(...args); }
  });
  it("keeps batch display count comparison and owner-first database argument order", async () => {
    const updates = []; for (const count of [0, 1, -1, "2", NaN]) { db.batchUpdatePlayerDisplayNames.mockResolvedValue(count); expect(await service.batchSyncPlayerDisplayNames(updates, "u")).toBe(count > 0); } expect(db.batchUpdatePlayerDisplayNames).toHaveBeenCalledWith("u", updates);
  });
  it("soft deletes accounts without clearing money logs or exposing account cleanup", async () => {
    for (const ok of [false, true, 2]) {
      db.softDeletePlayerRow.mockResolvedValue(ok);
      expect(await service.deletePlayer(7, " reason ", "u")).toBe(!!ok);
    }
    expect(db.softDeletePlayerRow).toHaveBeenCalledWith(7, " reason ", "u");
    expect(db.deleteMoneyLogsByPlayer).not.toHaveBeenCalled();
    expect(Object.hasOwn(service, "deletePlayerData")).toBe(false);
  });
  it("projects money logs with both casing aliases and exact auto-withdraw rules", async () => {
    db.fetchMoneyLogById.mockResolvedValue({ id: "7", player_id: "8", type: "Withdraw", description: "5sec", money: "9", currency: "", is_auto: false, create_at: "10", updated_at: "raw" }); expect(await service.getMoneyLog(7, "u")).toMatchObject({ logId: 7, ID: 7, playerId: "8", PlayerID: "8", Money: 9, Currency: "", Description: "5sec", IsAuto: 1, CreateAt: 10, updatedAt: "raw" });
  });
  it("retains money pagination coercion, concatenation and full data totals", async () => {
    db.fetchMoneyLogsByPlayer.mockResolvedValue([null, ...[1, 2, 3, 4, 5].map(id => ({ id }))]); const result = await service.listMoneyLogs(7, "2", "2", "u"); expect(result.list.map(row => row.ID)).toEqual([3, 4, 5]); expect(result.total).toBe(5); expect(result.RecordCount).toBe(5); expect(result.pageSize).toBe("2"); expect(result.data).toHaveLength(5);
  });
  it("preserves money save aliases, numeric fallbacks and exact automatic flags", async () => {
    db.upsertMoneyLog.mockResolvedValue({ id: 7 }); await service.saveMoneyLog({ ID: "7", PlayerID: "8", Type: "Withdraw", Money: "bad", Description: "10s", Currency: "USD", CreateAt: 0 }, " u "); expect(db.upsertMoneyLog).toHaveBeenCalledWith({ id: 7, user_id: " u ", player_id: 8, type: "Withdraw", money: 0, currency: "USD", description: "10s", is_auto: 1, create_at: 0 });
  });
  it("keeps raw numeric creation times and date fallback without adding finite guards", async () => {
    for (const [value, expected] of [[Infinity, Infinity], [-1, -1], ["bad", 1700000000000], [undefined, 1700000000000], ["2026-11-20 12:00:00", Date.parse("2026-11-20T12:00:00")]]) { await service.saveMoneyLog({ createAt: value }, "u"); expect(db.upsertMoneyLog.mock.lastCall[0].create_at).toBe(expected); }
  });
  it("propagates ordinary database errors without successful fallback results", async () => {
    const failure = Error("database failure"); for (const [name, port, args] of [["getPlayer", "fetchPlayerById", [7]], ["saveMoneyLog", "upsertMoneyLog", [{}]], ["deletePlayer", "softDeletePlayerRow", [7]], ["listMoneyLogs", "fetchMoneyLogsByPlayer", [7]]]) { db[port].mockRejectedValue(failure); await expect(service[name](...args)).rejects.toBe(failure); }
  });
  it("runs host seed before migrations and stops the player migration after success", async () => {
    const trace = []; host.seed.mockImplementation(() => trace.push("seed")); db.migratePlayersJsonToRds.mockImplementation(async () => { trace.push("players"); return { ok: true }; }); host.presence.mockImplementation(async () => trace.push("presence")); await service.ensureSeed(); await service.ensureSeed(); expect(trace).toEqual(["seed", "players", "presence", "seed", "presence"]);
  });
  it("retries ordinary migration failure on the next sequential request", async () => {
    db.migratePlayersJsonToRds.mockRejectedValueOnce(Error("temporary")); await expect(service.ensureSeed()).resolves.toBeUndefined(); await service.ensureSeed(); expect(db.migratePlayersJsonToRds).toHaveBeenCalledTimes(2); expect(host.presence).toHaveBeenCalledTimes(2);
  });
  it("preserves the existing first-caller catch and concurrent-waiter rejection boundary", async () => {
    let reject; const failure = Error("temporary"); db.migratePlayersJsonToRds.mockImplementation(() => new Promise((_, no) => { reject = no; })); const settled = Promise.allSettled([service.ensureSeed(), service.ensureSeed()]); reject(failure); const result = await settled; expect(result[0].status).toBe("fulfilled"); expect(result[1]).toEqual({ status: "rejected", reason: failure }); expect(host.presence).toHaveBeenCalledTimes(1);
  });
  it("marks the player migration complete after the original owner constraint errors", async () => {
    db.migratePlayersJsonToRds.mockRejectedValueOnce(Object.assign(Error("constraint"), { code: "23514" })); await service.ensureSeed(); await service.ensureSeed(); expect(db.migratePlayersJsonToRds).toHaveBeenCalledTimes(1); expect(host.presence).toHaveBeenCalledTimes(2);
  });
  it("propagates synchronous host seed errors before any migration", async () => {
    const failure = Error("host seed"); host.seed.mockImplementation(() => { throw failure; }); await expect(service.ensureSeed()).rejects.toBe(failure); expect(db.migratePlayersJsonToRds).not.toHaveBeenCalled(); expect(host.presence).not.toHaveBeenCalled();
  });
  it("retains the empty legacy account view and no-op removal", () => {
    const first = service.getAccountsFromKv(); expect(first).toEqual([]); expect(service.getAccountsFromKv()).not.toBe(first); expect(service.removeAccountFromKv()).toBeUndefined();
  });
});
