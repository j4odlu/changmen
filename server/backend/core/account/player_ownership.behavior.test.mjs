import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchPlayersByIds: h.fetch }));
import { assertPlayerOwnedByUser, assertPlayersOwnedByUser, isPredictFunPlayerRow } from "./player_ownership.js";
beforeEach(() => { vi.resetAllMocks(); h.fetch.mockResolvedValue([]); });
const row = (id, fields = {}) => ({ id, ownerUserId: "owner", ...fields });

describe("player ownership and canonical row behavior", () => {
  it("rejects falsy users before ID conversion or snapshot/database reads", async () => {
    const ids = { map() { throw Error("must not read IDs"); } }; for (const user of [undefined, null, false, 0, ""]) expect(await assertPlayersOwnedByUser(ids, user)).toEqual({ ok: false, msg: "请先登录" }); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("retains Number conversion, positive filtering and first-seen deduplication without new integer checks", async () => {
    const ids = ["7", 7, 0, -1, "bad", Infinity, 7.5, true, null]; h.fetch.mockResolvedValue([row(1), row(7.5), row(Infinity), row(7)]); const result = await assertPlayersOwnedByUser(ids, "owner"); expect(h.fetch).toHaveBeenCalledExactlyOnceWith([7, Infinity, 7.5, 1]); expect(result.players.map(player => player.id)).toEqual([7, Infinity, 7.5, 1]);
  });
  it("returns the existing invalid-ID message without querying for an empty valid set", async () => {
    for (const ids of [undefined, null, [], [0, -1, "bad"]]) expect(await assertPlayersOwnedByUser(ids, "owner")).toEqual({ ok: false, msg: "accountId 无效，请先调用 Client_CreateTagPlatform" }); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("uses provided empty snapshots and only falls back to DB for nullish snapshots", async () => {
    h.fetch.mockResolvedValue([row(7)]); expect(await assertPlayersOwnedByUser([7], "owner", [])).toEqual({ ok: false, msg: "playerId 7 不存在，请先调用 Client_CreateTagPlatform" }); expect(h.fetch).not.toHaveBeenCalled();
    for (const snapshot of [null, undefined]) expect((await assertPlayersOwnedByUser([7], "owner", snapshot)).ok).toBe(true); expect(h.fetch).toHaveBeenCalledTimes(2);
  });
  it("projects only canonical fields into fresh player objects and retains copied value references", async () => {
    const credit = { raw: true }, source = row("7", { platformId: 2, platformName: "馆", provider: 1, playerName: "member", credit, totalBalance: 4, createdAt: 5, updatedAt: 6, token: "not-returned", privateKey: "not-returned" }); const result = await assertPlayersOwnedByUser([7], "owner", [source]);
    expect(result).toEqual({ ok: true, players: [{ id: 7, ownerUserId: "owner", platformId: 2, platformName: "馆", provider: "1", playerName: "member", credit, totalBalance: 4, createdAt: 5, updatedAt: 6 }] }); expect(result.players[0]).not.toBe(source); expect(result.players[0].credit).toBe(credit); expect(source.token).toBe("not-returned");
  });
  it("keeps last duplicate row indexing and nullish id/playerId precedence", async () => {
    expect((await assertPlayersOwnedByUser([7], "owner", [row(7), row("7", { ownerUserId: "other" })])).msg).toBe("playerId 7 不属于当前用户");
    expect((await assertPlayersOwnedByUser([7], "owner", [row(null, { playerId: "7" })])).ok).toBe(true); expect((await assertPlayersOwnedByUser([7], "owner", [row(0, { playerId: 7 })])).ok).toBe(false);
  });
  it("requires a truthy owner and exact String(userId) equality without case or whitespace normalization", async () => {
    for (const ownerUserId of [null, undefined, "", 0]) expect((await assertPlayersOwnedByUser([7], "owner", [row(7, { ownerUserId })])).msg).toBe("playerId 7 未完成归属迁移，拒绝操作");
    for (const ownerUserId of [7, "OWNER", " owner "]) expect((await assertPlayersOwnedByUser([7], "owner", [row(7, { ownerUserId })])).msg).toBe("playerId 7 不属于当前用户");
    expect((await assertPlayersOwnedByUser([7], { toString: () => "owner" }, [row(7)])).ok).toBe(true);
  });
  it("reports the first requested failure in ID order rather than snapshot order", async () => {
    const rows = [row(7, { ownerUserId: "" }), row(8, { ownerUserId: "other" })]; expect((await assertPlayersOwnedByUser([9, 8, 7], "owner", rows)).msg).toMatch(/^playerId 9 不存在/); expect((await assertPlayersOwnedByUser([8, 7, 9], "owner", rows)).msg).toBe("playerId 8 不属于当前用户"); expect((await assertPlayersOwnedByUser([7, 8, 9], "owner", rows)).msg).toBe("playerId 7 未完成归属迁移，拒绝操作");
  });
  it("preserves repeated owner, ID and user coercion reads during indexing and projection", async () => {
    let idReads = 0, ownerReads = 0, userConversions = 0; const source = { get id() { idReads++; return 7; }, get ownerUserId() { ownerReads++; return "owner"; } }; expect((await assertPlayersOwnedByUser([7], { toString() { userConversions++; return "owner"; } }, [source])).ok).toBe(true); expect(idReads).toBe(2); expect(ownerReads).toBe(3); expect(userConversions).toBe(1);
  });
  it("awaits one DB read and propagates rejection instead of accepting an empty result", async () => {
    let release; h.fetch.mockReturnValueOnce(new Promise(resolve => { release = resolve; })); let settled = false; const pending = assertPlayersOwnedByUser([7], "owner").then(value => { settled = true; return value; }); await Promise.resolve(); expect(settled).toBe(false); release([row(7)]); expect((await pending).ok).toBe(true);
    const reason = Error("database"); h.fetch.mockRejectedValueOnce(reason); await expect(assertPlayersOwnedByUser([7], "owner")).rejects.toBe(reason);
  });
  it("retains single-player delegation and its distinct success envelope", async () => {
    h.fetch.mockResolvedValue([row(7)]); const result = await assertPlayerOwnedByUser("7", "owner"); expect(Object.keys(result)).toEqual(["ok", "player"]); expect(result.player.id).toBe(7); expect(h.fetch).toHaveBeenCalledExactlyOnceWith([7]); h.fetch.mockResolvedValue([]); expect((await assertPlayerOwnedByUser(7, "owner")).msg).toMatch(/^playerId 7 不存在/);
  });
  it("indexes all rows before ownership decisions and does not await snapshot promises", async () => {
    await expect(assertPlayersOwnedByUser([9], "owner", [row(7), null])).rejects.toBeInstanceOf(TypeError); await expect(assertPlayersOwnedByUser([7], "owner", Promise.resolve([row(7)]))).rejects.toBeInstanceOf(TypeError); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("propagates ID, row and user coercion errors at their original stages", async () => {
    const reason = Error("coercion"); await expect(assertPlayersOwnedByUser([Symbol("id")], "owner")).rejects.toBeInstanceOf(TypeError); expect(h.fetch).not.toHaveBeenCalled();
    await expect(assertPlayersOwnedByUser([7], { toString() { throw reason; } }, [row(7)])).rejects.toBe(reason); await expect(assertPlayersOwnedByUser([7], "owner", [row(7, { provider: { toString() { throw reason; } } })])).rejects.toBe(reason);
  });
  it("retains PredictFun provider priority, trimmed casing and legacy platform-name substring matches", () => {
    expect(isPredictFunPlayerRow({ provider: " PredictFun ", get platformName() { throw Error("unused name"); } })).toBe(true);
    for (const platformName of [" PREDICTFUN ", "prefix predict.fun suffix", "notpredictfun-suffix"]) expect(isPredictFunPlayerRow({ provider: "other", platformName })).toBe(true);
    for (const player of [null, undefined, {}, { provider: "pf" }, { provider: "other", platformName: "other" }]) expect(isPredictFunPlayerRow(player)).toBe(false);
  });
});
