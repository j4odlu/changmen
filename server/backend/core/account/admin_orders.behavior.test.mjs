import { beforeEach, describe, expect, it, vi } from "vitest";
const ports = vi.hoisted(() => Object.fromEntries(["page", "all", "profiles", "players", "matches", "delete", "enrich", "lookup", "payload", "visible", "resolve"].map(name => [name, vi.fn()])));
vi.mock("@changmen/db", async () => ({
  ...await import("@changmen/db/order_link_filter.js"),
  fetchOrdersAdminPage: ports.page, fetchOrdersAdminAll: ports.all, fetchProfilesAdmin: ports.profiles,
  fetchTeams: async () => [],
  fetchPlayersByIdsIncludingDeleted: ports.players, fetchClientMatches: ports.matches, deleteOrdersByIds: ports.delete,
}));
vi.mock("./order_store.js", async () => ({ ...await import("./order/dto.js"), ...await import("./order/date_key.js"), enrichOrdersBelongingToDate: ports.enrich }));
vi.mock("../admin_tools/user_log_lookup.js", () => ({ lookupOrderLogs: ports.lookup, toAdminOrderLogPayload: ports.payload }));
vi.mock("../auth/role_filter.js", () => ({ getVisibleUserIds: ports.visible, resolveVisibleUserIds: ports.resolve }));
import { mapAdminOrderRow, attachPlayerDisplayToAdminOrders as attach, listAdminOrders, parseAdminOrderIdList, deleteAdminOrders, listAdminOrdersMatrix, listAdminOrderLogs } from "./admin_orders.js";
const row = fields => ({ id: 1, user_id: "u", order_id: "order", provider: "OB", player_id: 0, create_at: 100, raw: {}, ...fields });
const admin = { role: "admin" }, leader = { role: "leader" };
beforeEach(() => {
  for (const port of Object.values(ports)) port.mockReset();
  for (const name of ["all", "profiles", "players", "matches"]) ports[name].mockResolvedValue([]);
  ports.page.mockResolvedValue({ rows: [], total: 0 }); ports.delete.mockResolvedValue(1);
  ports.enrich.mockImplementation(async rows => rows); ports.resolve.mockReturnValue(new Set(["u"]));
  ports.visible.mockResolvedValue(new Set(["u"])); ports.lookup.mockResolvedValue({ ok: true }); ports.payload.mockImplementation(value => value);
});
describe("admin order orchestration compatibility", () => {
  it("keeps HTML labels and match ID precedence while ignoring array raw", () => {
    expect(mapAdminOrderRow(row({ match: "<b>A&nbsp; B</b>", raw: { matchId: "7", MatchId: 8 } }))).toMatchObject({ matchId: 7, matchKey: "id:7", matchLabel: "A B", matchStartTime: 0 });
    expect(mapAdminOrderRow(row({ raw: Object.assign([], { matchId: 7 }) }))).toMatchObject({ matchId: 0, matchKey: "o:1", matchLabel: "—" });
  });
  it("retains raw start precedence, negative times and map values without normalization", () => {
    const index = { byId: new Map([[7, undefined]]), byTitle: new Map([["A", 900]]) };
    expect(mapAdminOrderRow(row({ raw: { matchId: 7, startTime: -9 } }), index).matchStartTime).toBe(-9);
    expect(mapAdminOrderRow(row({ match: "A", raw: { matchId: 7 } }), index).matchStartTime).toBeUndefined();
    expect(mapAdminOrderRow(row({ raw: { matchId: 7 } }), 1).matchStartTime).toBe(0);
  });
  it("shares real PM/PF DTO rules and preserves optional property presence", () => {
    const result = mapAdminOrderRow(row({ provider: "Polymarket", raw: { pmMatchResult: "equal_split", pmOrderPrice: 0.4, pmGtcExecutionId: "gtc", pmGtcBuyShares: 5 } }));
    expect(result).toMatchObject({ pmMatchResult: "equal_split", pmGtcExecutionId: "gtc", pmGtcBuyShares: 5 });
    expect(Object.hasOwn(result, "pmSubmittedPrice")).toBe(false);
    expect(mapAdminOrderRow(row({ provider: "Polymarket", raw: { pmOrderPrice: 0.4 } })).pmSubmittedPrice).toBe(0.4);
    const plain = mapAdminOrderRow(row()); expect(Object.hasOwn(plain, "pmSubmittedPrice")).toBe(false); expect(Object.hasOwn(plain, "pmTokenId")).toBe(true);
  });
  it("returns the same list when no positive player IDs exist", async () => {
    const list = Object.freeze([{ playerId: -1 }]); expect(await attach(list)).toBe(list); expect(await attach(null)).toEqual([]); expect(ports.players).not.toHaveBeenCalled();
  });
  it("deduplicates positive player IDs and keeps last matching deleted player display", async () => {
    const missing = { playerId: 8 }, list = [{ playerId: "7" }, { playerId: 7 }, missing];
    ports.players.mockResolvedValue([{ id: 7, playerName: "first" }, { playerId: "7", playerName: " Last ", platformName: " OB ", deletedAt: 0, accountData: { venueAccountName: " venue " } }]);
    const result = await attach(list); expect(ports.players).toHaveBeenCalledWith([7, 8]); expect(result[0]).toMatchObject({ playerName: "Last", platformName: "OB", venueAccountName: "venue", playerDeleted: true }); expect(result[2]).toBe(missing); expect(list[0]).toEqual({ playerId: "7" });
  });
  it("denies an invisible requested user before fetching orders", async () => {
    expect(await listAdminOrders({ date: " day ", userId: "other", pageIndex: 2.5, pageSize: 7000 }, leader)).toEqual({ date: " day ", list: [], total: 0, pageIndex: 2.5, pageSize: 5000, hasMore: false });
    expect(ports.page).not.toHaveBeenCalled(); expect(ports.enrich).not.toHaveBeenCalled();
  });
  it("forwards an empty visible set as restricted scope and keeps fractional pagination", async () => {
    ports.resolve.mockReturnValue(new Set()); await listAdminOrders({ date: "d", pageIndex: 1.5, pageSize: 2.5, player_id: "3.5" }, leader);
    expect(ports.page).toHaveBeenCalledWith({ dateKey: "d", userId: undefined, provider: undefined, playerId: 3.5, userIds: [], pageIndex: 1.5, pageSize: 2.5 });
  });
  it("leaves admin and null caller unrestricted without profile reads", async () => {
    await listAdminOrders({ date: "d", userId: " u ", playerId: Infinity }, admin); await listAdminOrders({ date: "d" });
    expect(ports.profiles).not.toHaveBeenCalled(); expect(ports.page.mock.calls[0][0]).toMatchObject({ userId: " u ", playerId: undefined, userIds: undefined });
  });
  it("filters enriched siblings by provider but keeps SQL total and hasMore", async () => {
    ports.page.mockResolvedValue({ rows: [row()], total: "99" }); ports.enrich.mockResolvedValue([row({ provider: " OB " }), row({ provider: "PB" })]);
    const result = await listAdminOrders({ date: "d", provider: "OB", pageSize: 2 }); expect(result.list).toHaveLength(1); expect(result.total).toBe(99); expect(result.hasMore).toBe(true);
    expect((await listAdminOrders({ date: "d", provider: " OB " })).list).toEqual([]);
  });
  it("retains input array identity and malformed JSON as a literal ID", () => {
    const ids = Object.freeze([" 7 ", {}, 7]); expect(parseAdminOrderIdList(ids)).toBe(ids); expect(parseAdminOrderIdList(" [bad ")).toEqual(["[bad"]); expect(parseAdminOrderIdList("7,8")).toEqual(["7,8"]); expect(parseAdminOrderIdList(" [7,\"8\"] ")).toEqual([7, "8"]);
  });
  it("keeps nullish, empty, scalar and object ID parsing behavior", () => {
    const marker = {}; expect(parseAdminOrderIdList(marker)[0]).toBe(marker); expect(parseAdminOrderIdList(false)).toEqual([false]); for (const input of [null, undefined, "", "  "]) expect(parseAdminOrderIdList(input)).toEqual([]);
  });
  it("checks delete permission before body access or database writes", async () => {
    const body = Object.defineProperty({}, "orderIds", { get() { throw Error("body read"); } }); await expect(deleteAdminOrders(body, leader)).rejects.toThrow("仅管理员可删除订单"); expect(ports.delete).not.toHaveBeenCalled();
  });
  it("retains nullish ID aliases and original database delete result", async () => {
    const ids = [], deleted = { count: 2 }; ports.delete.mockResolvedValue(deleted); const result = await deleteAdminOrders({ orderIds: ids, ids: [7] }, admin); expect(ports.delete).toHaveBeenCalledWith(ids); expect(result.deleted).toBe(deleted);
    ports.delete.mockResolvedValue(0); await expect(deleteAdminOrders({ id: 7 })).rejects.toThrow("删除失败或订单不存在");
  });
  it("starts matrix order and match reads concurrently before enrichment", async () => {
    let release; ports.all.mockImplementation(() => new Promise(resolve => { release = resolve; })); const pending = listAdminOrdersMatrix({ date: "d" }, admin); expect(ports.all).toHaveBeenCalled(); expect(ports.matches).toHaveBeenCalled(); expect(ports.enrich).not.toHaveBeenCalled(); release([]); await pending;
  });
  it("uses last match ID time and first title time and retains enriched matrix siblings", async () => {
    ports.enrich.mockResolvedValue([row({ raw: { matchId: 7 } }), row({ id: 2, provider: "PB", match: "A" })]);
    ports.matches.mockResolvedValue([{ id: 7, title: "<b>A</b>", start_time: 11 }, { id: 7, title: "A", start_time: 22 }]);
    const result = await listAdminOrdersMatrix({ date: "d", provider: "OB" }, leader); expect(result.total).toBe(2); expect(result.list.map(r => r.matchStartTime)).toEqual([22, 11]); expect(ports.all).toHaveBeenCalledWith({ dateKey: "d", provider: "OB", userIds: ["u"] });
  });
  it("checks missing log user before visibility or evidence requirements", async () => {
    await expect(listAdminOrderLogs({}, leader)).rejects.toThrow("缺少 userId"); expect(ports.visible).not.toHaveBeenCalled(); expect(ports.lookup).not.toHaveBeenCalled();
  });
  it("checks log visibility before querying or evidence validation", async () => {
    await expect(listAdminOrderLogs({ userId: "other" }, leader)).rejects.toThrow("无权查看该用户的日志"); expect(ports.lookup).not.toHaveBeenCalled();
  });
  it("accepts zero link and forwards raw diagnostic fields and normalized order ID", async () => {
    const marker = {}, payload = { ok: true, marker }; ports.lookup.mockResolvedValue(marker); ports.payload.mockReturnValue(payload);
    expect(await listAdminOrderLogs({ user_id: " u ", LinkID: 0, OrderID: 7, preferDirect: "true", paddingMs: "-1", eventId: marker }, admin)).toBe(payload);
    expect(ports.lookup).toHaveBeenCalledWith(expect.objectContaining({ userId: "u", link: 0, orderId: "7", preferDirect: true, paddingMs: "-1", eventId: marker })); expect(ports.payload).toHaveBeenCalledWith(marker);
  });
  it("retains missing evidence and unsuccessful payload errors", async () => {
    await expect(listAdminOrderLogs({ userId: "u", orderId: 0 }, admin)).rejects.toThrow("请指定 linkId、orderId 或执行编号"); ports.payload.mockReturnValue({ ok: false, error: "failure" }); await expect(listAdminOrderLogs({ userId: "u", attemptId: 1 }, admin)).rejects.toThrow("failure");
  });
  it("propagates port failures without subsequent reads or writes", async () => {
    ports.page.mockRejectedValue(Error("page failure")); await expect(listAdminOrders({ date: "d" }, admin)).rejects.toThrow("page failure"); expect(ports.enrich).not.toHaveBeenCalled(); ports.delete.mockRejectedValue(Error("delete failure")); await expect(deleteAdminOrders({ id: 7 }, admin)).rejects.toThrow("delete failure");
  });
});
