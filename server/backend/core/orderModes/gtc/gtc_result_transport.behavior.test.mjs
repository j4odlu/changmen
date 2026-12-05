import { beforeEach, expect, test, vi } from "vitest";
import { handlePmGtc } from "./handler.js";
import { readGtcConfirmedResults, syncGtcConfirmedResult, saveClientGtcOrders } from "./results.js";

const ports = vi.hoisted(() => ({ list: vi.fn(), imported: vi.fn(), owned: vi.fn(), fetch: vi.fn(), save: vi.fn(), ordinary: vi.fn(), bind: vi.fn() }));
vi.mock("@changmen/db", async original => ({ ...await original(), listPmGtc: ports.list, listPmGtcClientImport: ports.imported, fetchOrdersByPlayerOrderIdsStrict: ports.fetch, savePmGtcConfirmedResult: ports.save }));
vi.mock("../../account/player_ownership.js", () => ({ assertPlayerOwnedByUser: ports.owned }));
vi.mock("../../account/order_store.js", () => ({ saveOrder: ports.ordinary, saveOrderBind: ports.bind }));
vi.mock("../../account/order/dto.js", () => ({ toClientOrder: row => ({ OrderID: row.order_id, Type: row.provider, PlayerID: row.player_id }) }));
const id = "abcdefab-abcd-abcd-abcd-abcdefabcdef", hash = `0x${"a".repeat(64)}`;
const anchor = () => ({ executionId: id, playerId: 1, provider: "Polymarket", orderId: hash });
const zero = () => ({ executionId: id, orderId: hash, playerId: 1, linkId: -100, createdAt: 1, revision: 0, match: "m", bet: "b", item: "i", tokenId: "t", conditionId: "c", buyShares: "0", principalUsdc: "0", feeUsdc: "0", fills: [], acceptedOrder: { shares: "10", price: "0.5" }, financial: { pmShares: 0, pmFillPrice: 0, pmStakeUsdc: 0, pmFeeUsdc: 0, odds: 0, betMoney: 0 } });
beforeEach(() => { vi.resetAllMocks(); ports.owned.mockResolvedValue({ ok: true, player: { provider: "Polymarket" } }); ports.fetch.mockResolvedValue([]); ports.save.mockResolvedValue(true); });

test.each(["Pm_GtcSyncResult", "Pm_GtcReadResults", "Pm_GtcRecover", "Pm_GtcList"])("authentication precedes body property access for %s", async action => {
  const body = new Proxy({}, { get() { throw Error("body accessed before authentication"); } });
  await expect(handlePmGtc(action, body, null)).rejects.toThrow("请先登录"); expect(ports.owned).not.toHaveBeenCalled();
});
test("client import takes precedence over malformed lower-priority list filters", async () => {
  const imported = []; ports.imported.mockResolvedValue(imported);
  expect(await handlePmGtc("Pm_GtcList", { clientImport: "true", betRowId: "bad", knownRevisions: "[" }, "owner")).toBe(imported);
  expect(ports.imported).toHaveBeenCalledExactlyOnceWith("owner"); expect(ports.list).not.toHaveBeenCalled();
});
test("known revisions retain getter access order without coercing or cloning the object", async () => {
  const trace = [], known = { get [id]() { trace.push("revision"); return 2; } };
  await handlePmGtc("Pm_GtcList", { knownRevisions: known }, "owner");
  expect(trace).toEqual(["revision"]); expect(ports.list.mock.calls[0][2]).toBe(known);
});
test("sync preserves accepted zero-fill results and passes the authenticated owner", async () => {
  const result = zero(); expect(await syncGtcConfirmedResult({ result: JSON.stringify(result), owner: "foreign" }, "owner")).toBe(true);
  expect(ports.save).toHaveBeenCalledExactlyOnceWith("owner", result); expect(ports.ordinary).not.toHaveBeenCalled();
});
test("sync ownership failure never reaches persistence", async () => {
  ports.owned.mockResolvedValue({ ok: false, msg: "foreign player" });
  await expect(syncGtcConfirmedResult({ result: zero() }, "owner")).rejects.toThrow("foreign player"); expect(ports.save).not.toHaveBeenCalled();
});
test("sync persistence rejection retains the original failure object", async () => {
  const failure = { marker: "save" }; ports.save.mockRejectedValue(failure);
  await expect(syncGtcConfirmedResult({ result: zero() }, "owner")).rejects.toBe(failure);
});
test("read grouping preserves player order and keeps repeated exact anchors", async () => {
  const first = anchor(), second = { ...anchor(), playerId: 2, provider: "RAY", orderId: "ray" };
  await readGtcConfirmedResults({ anchors: [second, first, second] }, "owner");
  expect(ports.fetch.mock.calls).toEqual([[2, "owner", ["ray", "ray"]], [1, "owner", [hash]]]);
});
test("sparse anchors retain the original traversal failure before DB reads", async () => {
  await expect(readGtcConfirmedResults({ anchors: Array(1) }, "owner")).rejects.toBeInstanceOf(TypeError);
  expect(ports.owned).not.toHaveBeenCalled(); expect(ports.fetch).not.toHaveBeenCalled();
});
test("exact results exclude sells without replacing them with a same-Link order", async () => {
  ports.fetch.mockResolvedValue([{ user_id: "owner", player_id: "1", provider: "Polymarket", order_id: hash, raw: { pmSide: "sell", pmGtcExecutionId: id } }, { user_id: "owner", player_id: 1, provider: "Polymarket", order_id: "different", link: -100 }]);
  expect(await readGtcConfirmedResults({ anchors: [anchor()] }, "owner")).toEqual([]);
});
test("stored execution identity comparisons do not coerce numbers to strings", async () => {
  ports.fetch.mockResolvedValue([{ user_id: "owner", player_id: 1, provider: "Polymarket", order_id: hash, raw: { pmGtcExecutionId: 47 } }]);
  await expect(readGtcConfirmedResults({ anchors: [anchor()] }, "owner")).rejects.toThrow("身份冲突");
});
test("non-string origins are validated without coercing their toString", async () => {
  const toString = vi.fn(() => { throw Error("must not coerce"); }), origins = { toString };
  expect(await saveClientGtcOrders({ playerId: 1, orders: "[]", origins }, "owner")).toEqual({ ok: false, msg: "GTC 原单结果身份缺失" });
  expect(toString).not.toHaveBeenCalled(); expect(ports.fetch).not.toHaveBeenCalled();
});
