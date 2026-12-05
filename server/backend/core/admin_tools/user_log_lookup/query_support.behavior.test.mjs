import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ userId: vi.fn(), userName: vi.fn(), query: vi.fn(), orders: vi.fn(), summarize: vi.fn(), direct: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchUserById: h.userId, fetchUserByName: h.userName, fetchOrderObservations: h.query, fetchOrdersByLinks: h.orders,
  fetchBettingUserLogsInRange: vi.fn(), fetchFootballOrderByVenueOrderId: vi.fn(), fetchOrderByOrderId: vi.fn(), fetchOrdersByLink: vi.fn() }));
vi.mock("../order_observation.js", () => ({ summarizeOrderObservations: h.summarize }));
vi.mock("./payload.js", () => ({ directObservationResult: h.direct, normalizeOrderRow: vi.fn(), footballOrderToLogOrderRow: vi.fn(), diagnosticOrderRecords: vi.fn() }));
import { resolveLookupUser, lookupObservationOnly } from "./lookup_query_support.ts";
const user = Object.freeze({ id: "owner", user_name: "alice" }), anchor = Object.freeze({ type: "eventId", value: "event-123" });
const event = extra => ({ provider: "Polymarket", accountId: 7, orderId: "o1", linkId: 123, occurredAt: 1000, ...extra });
const order = extra => ({ provider: "Polymarket", player_id: "7", order_id: "o1", link: "123", status: "Pending", ...extra });
beforeEach(() => {
  for (const mock of Object.values(h)) mock.mockReset();
  h.userId.mockResolvedValue(user); h.userName.mockResolvedValue(user);
  h.query.mockResolvedValue({ status: "available", events: [event()], truncated: false });
  h.orders.mockResolvedValue([order()]); h.summarize.mockImplementation(query => ({ ...query, mode: "shadow", issues: [], attempts: [] }));
  h.direct.mockImplementation((...args) => ({ marker: "direct", args }));
});
describe("query support compatibility", () => {
  it.each([undefined, null, {}, { userId: 0 }, { userId: false }, { userId: "  " }, { userName: " " }])("does not query a missing user selector: %j", async options => {
    expect(await resolveLookupUser(options)).toBeNull(); expect(h.userId).not.toHaveBeenCalled(); expect(h.userName).not.toHaveBeenCalled();
  });
  it("prefers a trimmed user ID and returns the DB row by reference", async () => {
    expect(await resolveLookupUser({ userId: "  owner ", userName: "ignored" })).toBe(user);
    expect(h.userId).toHaveBeenCalledWith("owner"); expect(h.userName).not.toHaveBeenCalled();
  });
  it("uses the trimmed name only after the ID becomes empty", async () => {
    expect(await resolveLookupUser({ userId: " ", userName: " alice " })).toBe(user); expect(h.userName).toHaveBeenCalledWith("alice");
  });
  it("does not fall back to a name when the ID query returns null", async () => {
    h.userId.mockResolvedValue(null); expect(await resolveLookupUser({ userId: "owner", userName: "alice" })).toBeNull(); expect(h.userName).not.toHaveBeenCalled();
  });
  it("keeps raw string conversion and getter evaluation order", async () => {
    const trace = [], options = { get userId() { trace.push("id"); return { toString() { trace.push("id string"); return " "; } }; }, get userName() { trace.push("name"); return { toString() { trace.push("name string"); return " alice "; } }; } };
    await resolveLookupUser(options); expect(trace).toEqual(["id", "id string", "name", "name string"]); expect(h.userName).toHaveBeenCalledWith("alice");
  });
  it.each(["userId", "userName"])("propagates the original %s query rejection", async kind => {
    const failure = Error("synthetic user query"); h[kind].mockRejectedValue(failure); await expect(resolveLookupUser({ [kind]: "owner" })).rejects.toBe(failure);
  });
  it.each(["available", "unavailable", "other"])("preserves the empty %s observation error", async status => {
    h.query.mockResolvedValue({ status, events: [] }); const result = await lookupObservationOnly(user, anchor);
    expect(result).toEqual({ ok: false, error: status === "unavailable" ? "执行观察记录暂不可用" : "未找到订单或执行记录（可能尚未上传）" });
    expect(h.query).toHaveBeenCalledWith("owner", 0, 2000, [], {}); expect(h.orders).not.toHaveBeenCalled(); expect(h.direct).not.toHaveBeenCalled();
  });
  it("keeps the selector and original query references and uses the summary to select evidence", async () => {
    const selector = Object.freeze({ eventId: "event-123" }), query = Object.freeze({ status: "available", events: Object.freeze([]) });
    h.query.mockResolvedValue(query); h.summarize.mockReturnValue({ events: [event()] });
    const result = await lookupObservationOnly(user, anchor, 0, selector, true);
    expect(h.query.mock.calls[0][4]).toBe(selector); expect(h.summarize).toHaveBeenCalledWith(query);
    expect(result.args[0]).toBe(user); expect(result.args[1]).toBe(anchor); expect(result.args[3]).toBe(query);
  });
  it.each([false, undefined, 0, ""])("keeps order reads disabled for a falsy direct preference: %j", async preferDirect => {
    const result = await lookupObservationOnly(user, anchor, 0, {}, preferDirect); expect(h.orders).not.toHaveBeenCalled(); expect(result.args[4]).toEqual([]); expect(result.args[5]).toBe(preferDirect === undefined ? false : preferDirect);
  });
  it.each([true, "true", 1])("retains the helper's truthy direct preference: %j", async preferDirect => {
    const result = await lookupObservationOnly(user, anchor, 0, {}, preferDirect); expect(h.orders).toHaveBeenCalledWith("owner", [123]); expect(result.args[4]).toHaveLength(1); expect(result.args[5]).toBe(true);
  });
  it.each([{ provider: "RAY" }, { player_id: 8 }, { order_id: "other" }, { link: 124 }, { provider: undefined }, { player_id: "bad" }])("rejects a mismatched current order identity: %j", async changes => {
    h.orders.mockResolvedValue([order(changes)]); const result = await lookupObservationOnly(user, anchor, 0, {}, true); expect(result.args[4]).toEqual([]);
  });
  it("keeps strict event identities while preserving numeric order conversions and candidate order", async () => {
    const first = order({ marker: 1 }), second = order({ marker: 2 }); h.orders.mockResolvedValue([second, first]);
    const result = await lookupObservationOnly(user, anchor, 0, {}, true); expect(result.args[4]).toEqual([second, first]); expect(result.args[4][0]).toBe(second);
    h.query.mockResolvedValue({ status: "available", events: [event({ accountId: "7" })] }); expect((await lookupObservationOnly(user, anchor, 0, {}, true)).args[4]).toEqual([]);
    h.query.mockResolvedValue({ status: "available", events: [event({ orderId: 1 })] }); h.orders.mockResolvedValue([order({ order_id: 1 })]); expect((await lookupObservationOnly(user, anchor, 0, {}, true)).args[4]).toEqual([]);
  });
  it("deduplicates only nonzero safe integer links from complete references", async () => {
    h.query.mockResolvedValue({ status: "available", events: [event(), event(), event({ linkId: -1 }), event({ linkId: 0 }), event({ linkId: "123" }), event({ linkId: 1.5 }), event({ linkId: Infinity }), event({ linkId: Number.MAX_SAFE_INTEGER + 1 }), event({ linkId: 999, provider: "" }), event({ linkId: 888, orderId: "" }), event({ linkId: 777, accountId: undefined })] });
    await lookupObservationOnly(user, anchor, 0, {}, true); expect(h.orders).toHaveBeenCalledWith("owner", [123, -1]);
  });
  it("retains null account IDs as complete references and lets exact matching reject them", async () => {
    h.query.mockResolvedValue({ status: "available", events: [event({ accountId: null })] }); const result = await lookupObservationOnly(user, anchor, 0, {}, true);
    expect(h.orders).toHaveBeenCalledWith("owner", [123]); expect(result.args[4]).toEqual([]);
  });
  it.each([[55, [event(), event({ linkId: 999 })], 55, true], [0, [event(), event()], 123, false], [0, [event(), event({ linkId: 999 })], 0, false], [0, [event({ linkId: "123" })], "123", false]])("retains resolved Link values and read flags: %j", async (link, events, expected, queried) => {
    h.query.mockResolvedValue({ status: "available", events }); const result = await lookupObservationOnly(user, anchor, link);
    expect(result.args[2]).toBe(expected); expect(result.args[5]).toBe(queried); expect(h.orders).not.toHaveBeenCalled();
  });
  it("reads observations, summary, candidate orders and direct projection sequentially", async () => {
    let resolve; const pendingQuery = new Promise(done => { resolve = done; }); const trace = [];
    h.query.mockImplementation(() => { trace.push("query"); return pendingQuery; }); h.summarize.mockImplementation(query => { trace.push("summary"); return query; });
    h.orders.mockImplementation(async () => { trace.push("orders"); return []; }); h.direct.mockImplementation(() => { trace.push("direct"); return {}; });
    const pending = lookupObservationOnly(user, anchor, 0, {}, true); expect(trace).toEqual(["query"]);
    resolve({ status: "available", events: [event()] }); await pending; expect(trace).toEqual(["query", "summary", "orders", "direct"]);
  });
  it.each(["query", "summarize", "orders", "direct"])("propagates the original %s failure", async port => {
    const failure = Error("synthetic observation failure"); if (["query", "orders"].includes(port)) h[port].mockRejectedValue(failure); else h[port].mockImplementation(() => { throw failure; });
    await expect(lookupObservationOnly(user, anchor, 0, {}, true)).rejects.toBe(failure);
  });
  it("does not mutate frozen evidence or order rows", async () => {
    const events = Object.freeze([Object.freeze(event())]), query = Object.freeze({ status: "available", events }), row = Object.freeze(order()), rows = Object.freeze([row]);
    h.query.mockResolvedValue(query); h.orders.mockResolvedValue(rows); const result = await lookupObservationOnly(user, anchor, 0, Object.freeze({}), true);
    expect(result.args[3]).toBe(query); expect(result.args[4][0]).toBe(row); expect(query.events).toBe(events); expect(row.status).toBe("Pending");
  });
});
