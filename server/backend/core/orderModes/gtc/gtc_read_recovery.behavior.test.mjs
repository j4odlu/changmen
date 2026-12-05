import { beforeEach, expect, test, vi } from "vitest";
import { createGtcExecution } from "@changmen/shared/pm_gtc";
import { getGtcMonitorOrders, getGtcOrders } from "./orders.js";
import { recoverPmGtc } from "./recovery.js";

const mocks = vi.hoisted(() => ({ list: vi.fn(), records: vi.fn(), orders: vi.fn(), page: vi.fn() }));
vi.mock("@changmen/db", () => ({ listPmGtc: mocks.list, listPmGtcByIds: mocks.records, fetchOrdersByPlayerOrderIdsStrict: mocks.orders }));
vi.mock("../../account/order/dto.js", () => ({ toClientOrder: row => ({ PlayerID: Number(row.player_id), Type: row.provider, OrderID: row.order_id, Money: row.money }) }));
vi.mock("../../account/order_store.js", () => ({}));
vi.mock("../readOrders.js", () => ({ readOrdersForMode: mocks.page }));
const id = "abcdefab-abcd-abcd-abcd-abcdefabcdef";
const execution = (key = id) => ({ ...createGtcExecution(key, "owner", "wallet", "maker", { playerId: 1, orderHash: "buy", shares: "10", otherPlayerId: 0, otherProvider: "" }, 0), pmAuthorized: true, submit: "accepted", orderId: "buy" });
const raw = () => ({ user_id: "owner", player_id: "1", provider: "Polymarket", order_id: "BUY", money: 12 });
beforeEach(() => {
  vi.resetAllMocks(); mocks.list.mockResolvedValue([execution()]); mocks.records.mockResolvedValue([execution()]); mocks.orders.mockResolvedValue([raw()]);
});

test("empty monitor IDs skip all reads, including provided execution traversal", async () => {
  expect(await getGtcMonitorOrders({ ids: [] }, "owner", { [Symbol.iterator]() { throw Error("must not traverse"); } })).toEqual([]);
  expect(mocks.records).not.toHaveBeenCalled(); expect(mocks.orders).not.toHaveBeenCalled();
});
test("sparse ID arrays retain the undefined Set entry instead of silently filling it", async () => {
  mocks.records.mockResolvedValue([]);
  expect(await getGtcMonitorOrders({ ids: Array(2) }, "owner")).toEqual([]);
  expect(mocks.records).toHaveBeenCalledExactlyOnceWith("owner", [undefined]);
});
test("provided records skip the execution query and preserve input objects", async () => {
  const record = execution(), order = raw(), saved = structuredClone([record, order]); mocks.orders.mockResolvedValue([order]);
  expect(await getGtcMonitorOrders({ ids: [id] }, "owner", [record])).toEqual([{ PlayerID: 1, Type: "Polymarket", OrderID: "BUY", Money: 12, PmGtcExecutionId: id }]);
  expect(mocks.records).not.toHaveBeenCalled(); expect([record, order]).toEqual(saved);
});
test("null recovered records retain the nullish query fallback", async () => {
  await getGtcMonitorOrders({ ids: [id] }, "owner", null);
  expect(mocks.records).toHaveBeenCalledExactlyOnceWith("owner", [id]);
});
test("order page reads await persisted executions and pass the original body and owner", async () => {
  const records = [execution()], body = { date: "2026-11-24", pageIndex: "2" }, result = { list: [], total: 0 }; mocks.list.mockResolvedValue(records); mocks.page.mockResolvedValue(result);
  expect(await getGtcOrders(body, "owner")).toBe(result);
  expect(mocks.page).toHaveBeenCalledExactlyOnceWith(body, "owner", "GTC", records);
});
test("failed execution listing does not invoke the page reader", async () => {
  const failure = Error("execution read failed"); mocks.list.mockRejectedValue(failure);
  await expect(getGtcOrders({}, "owner")).rejects.toBe(failure); expect(mocks.page).not.toHaveBeenCalled();
});
test.each([false, "false"])("disabled discovery %s leaves requested financial recovery available", async discover => {
  const result = await recoverPmGtc({ discover, monitorIds: [id] }, "owner");
  expect(result.executions).toBeNull(); expect(result.orders[0].ok).toBe(true); expect(mocks.list).not.toHaveBeenCalled();
});
test("discovered financial recovery batches 1001 executions as 1000 plus one", async () => {
  const rows = Array.from({ length: 1001 }, (_, index) => execution(`${index.toString(16).padStart(8, "0")}-abcd-abcd-abcd-abcdefabcdef`));
  mocks.list.mockResolvedValue(rows); mocks.orders.mockResolvedValue([]);
  const result = await recoverPmGtc({}, "owner");
  expect(result.executions.rows).toBe(rows); expect(result.orders.map(section => section.ids.length)).toEqual([1000, 1]);
  expect(mocks.records).not.toHaveBeenCalled(); expect(mocks.orders).toHaveBeenCalledTimes(2);
});
test("requested financial reads start while execution discovery is still waiting", async () => {
  let release; mocks.list.mockImplementation(() => new Promise(done => { release = done; }));
  const pending = recoverPmGtc({ monitorIds: [id], recoverDiscovered: false }, "owner");
  await vi.waitFor(() => expect(mocks.orders).toHaveBeenCalledTimes(1)); release([execution()]);
  expect((await pending).orders[0].ok).toBe(true);
});
test("a malformed execution fails only its financial partition and later records still recover", async () => {
  const bad = { ...execution(), terminal: true, complete: true, open: "0", fills: null }, good = execution("11111111-abcd-abcd-abcd-abcdefabcdef");
  mocks.list.mockResolvedValue([bad, good]); mocks.orders.mockResolvedValue([]);
  const result = await recoverPmGtc({}, "owner");
  expect(result.executions.ok).toBe(true); expect(result.orders.map(section => [section.ok, section.ids])).toEqual([[false, [id]], [true, [good.id]]]);
});
test("Error.message getter failures reject recovery rather than becoming empty success", async () => {
  const failure = { reason: "message getter" }, error = Error(); Object.defineProperty(error, "message", { get() { throw failure; } }); mocks.list.mockRejectedValue(error);
  await expect(recoverPmGtc({}, "owner")).rejects.toBe(failure);
});
