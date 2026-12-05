import { beforeEach, expect, test, vi } from "vitest";
import { validateGtcConfirmedResult, saveClientGtcOrders } from "./results.js";
import { saveGtcOrders } from "./orders.js";

const ports = vi.hoisted(() => ({ owned: vi.fn(), records: vi.fn(), fetch: vi.fn(), save: vi.fn(), bind: vi.fn() }));
vi.mock("@changmen/db", async original => ({ ...await original(), listPmGtcByIds: ports.records, fetchOrdersByPlayerOrderIdsStrict: ports.fetch }));
vi.mock("../../account/player_ownership.js", () => ({ assertPlayerOwnedByUser: ports.owned }));
vi.mock("../../account/order_store.js", () => ({ saveOrder: ports.save, saveOrderBind: ports.bind }));
const id = "abcdefab-abcd-abcd-abcd-abcdefabcdef", hash = `0x${"a".repeat(64)}`;
const zero = () => ({ executionId: id, orderId: hash, playerId: 1, linkId: -100, createdAt: 1, revision: 0, match: "m", bet: "b", item: "i", tokenId: "t", conditionId: "c", buyShares: "0", principalUsdc: "0", feeUsdc: "0", fills: [], acceptedOrder: { shares: "10", price: "0.5" }, financial: { pmShares: 0, pmFillPrice: 0, pmStakeUsdc: 0, pmFeeUsdc: 0, odds: 0, betMoney: 0 } });
const order = () => ({ orderId: hash, provider: "Polymarket", pmGtcExecutionId: id });
const origin = () => ({ orderId: hash, provider: "Polymarket", playerId: 1, executionId: id });
const record = () => ({ id, plan: { playerId: 1, orderHash: hash, otherPlayerId: 2 }, orderId: hash, other: {} });
beforeEach(() => { vi.resetAllMocks(); ports.owned.mockResolvedValue({ ok: true, player: { provider: "Polymarket" } }); ports.records.mockResolvedValue([record()]); ports.fetch.mockResolvedValue([]); ports.save.mockResolvedValue(true); ports.bind.mockResolvedValue(true); });

test("validation preserves nullable optional fields and the original fill array reference", () => {
  const input = { ...zero(), status: null, clientMarket: null }, result = validateGtcConfirmedResult(input, "owner");
  expect(result.status).toBeNull(); expect(result.clientMarket).toBeNull(); expect(result.fills).toBe(input.fills); expect(input.financial).toEqual(result.financial);
});
test("validation never normalizes numeric zero into the required decimal string", () => {
  expect(() => validateGtcConfirmedResult({ ...zero(), buyShares: 0 }, "owner")).toThrow("不一致");
});
test("validation propagates original property getter exceptions without wrapping", () => {
  const failure = { marker: "financial getter" }, input = zero(); Object.defineProperty(input, "financial", { get() { throw failure; } });
  expect(() => validateGtcConfirmedResult(input, "owner")).toThrow(failure);
});
test("result writer ownership rejection precedes order decoding and origins access", async () => {
  ports.owned.mockResolvedValue({ ok: false, msg: "foreign player" });
  const body = { playerId: 1, get orders() { throw Error("must not decode"); }, get origins() { throw Error("must not read origins"); } };
  expect(await saveClientGtcOrders(body, "owner")).toEqual({ ok: false, msg: "foreign player" }); expect(ports.fetch).not.toHaveBeenCalled();
});
test("orders JSON decoding retains native coercion of non-string values", async () => {
  const orders = { toString() { return JSON.stringify([order()]); } };
  expect(await saveGtcOrders({ playerId: 1, orders }, "owner")).toEqual({ ok: true, info: true }); expect(ports.save).toHaveBeenCalledTimes(1);
});
test("null origins retain the legacy exact-execution save path", async () => {
  expect(await saveGtcOrders({ playerId: 1, orders: JSON.stringify([order()]), origins: null }, "owner")).toEqual({ ok: true, info: true });
  expect(ports.records).toHaveBeenCalledExactlyOnceWith("owner", [id]);
});
test("non-null origins select the client path before legacy execution reads", async () => {
  ports.fetch.mockResolvedValue([{ order_id: hash, raw: { pmGtcExecutionId: id } }]);
  expect(await saveGtcOrders({ playerId: 1, orders: JSON.stringify([order()]), origins: [origin()] }, "owner")).toEqual({ ok: true, info: true }); expect(ports.records).not.toHaveBeenCalled();
});
test.each([false, true])("legacy save returns the existing boolean outcome %s", async saved => {
  ports.save.mockResolvedValue(saved);
  expect(await saveGtcOrders({ playerId: 1, orders: JSON.stringify([order()]) }, "owner")).toEqual(saved ? { ok: true, info: true } : { ok: false, msg: "GTC 保存订单失败" });
});
test("legacy save does not lowercase or stringify the trusted execution key", async () => {
  expect(await saveGtcOrders({ playerId: 1, orders: JSON.stringify([{ ...order(), pmGtcExecutionId: id.toUpperCase() }]) }, "owner")).toMatchObject({ ok: false }); expect(ports.save).not.toHaveBeenCalled();
});
test("a canonical PM result still requires the matching persisted buy identity", async () => {
  ports.fetch.mockResolvedValue([{ order_id: hash, raw: { pmGtcExecutionId: 47 } }]);
  expect(await saveClientGtcOrders({ playerId: 1, orders: JSON.stringify([order()]), origins: [origin()] }, "owner")).toMatchObject({ ok: false }); expect(ports.save).not.toHaveBeenCalled();
});
test("ordinary writer rejection propagates unchanged after successful identity verification", async () => {
  const failure = { marker: "ordinary writer" }; ports.save.mockRejectedValue(failure);
  await expect(saveGtcOrders({ playerId: 1, orders: JSON.stringify([order()]) }, "owner")).rejects.toBe(failure);
});
