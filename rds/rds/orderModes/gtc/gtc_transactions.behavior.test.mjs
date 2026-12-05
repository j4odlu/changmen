import assert from "node:assert/strict";
import { beforeEach, afterEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ query: vi.fn(), connect: vi.fn(), release: vi.fn(), pool: null }));
vi.mock("../../common.js", () => ({ getPgPool: () => h.pool, _jsonb: (v, fallback) => JSON.stringify(v ?? fallback) }));
import { savePmGtcConfirmedResult } from "./pm_gtc_results.js";
import { _rdsUpsertOrders, upsertPmGtcOrders } from "./pm_gtc_orders_store.js";
const fill = { key: "one", tradeId: "trade", role: "MAKER", shares: "3", price: "0.5", status: "CONFIRMED" };
const result = () => ({ executionId: "execution", orderId: "ORDER", playerId: 9, revision: 1, linkId: 100, createdAt: 123, match: "A vs B", bet: "map", item: "A", tokenId: "token", conditionId: "condition", fills: [fill], financial: { pmShares: 3, pmFillPrice: 0.5, pmStakeUsdc: 1.5, pmFeeUsdc: 0, odds: 2, betMoney: 9.975 } });
const order = patch => ({ user_id: "owner", player_id: 9, order_id: "ORDER", provider: "Polymarket", create_at: 123, raw: { pmGtcExecutionId: "execution", pmSide: "buy" }, ...patch });
beforeEach(() => { vi.clearAllMocks(); h.query.mockReset().mockImplementation(async sql => ({ rows: sql.startsWith("SELECT provider,raw") ? [{ provider: "Polymarket", raw: { pmGtcResultRevision: 1, pmGtcExecutionId: "execution" } }] : [] })); h.pool = { connect: h.connect }; h.connect.mockResolvedValue({ query: h.query, release: h.release }); });
afterEach(() => vi.restoreAllMocks());
it("keeps confirmed transaction and advisory-lock ordering", async () => {
  await savePmGtcConfirmedResult("owner", result()); const calls = h.query.mock.calls;
  assert.equal(calls[0][0], "BEGIN"); assert.match(calls[1][0], /pg_advisory_xact_lock/); assert.deepEqual(calls[1][1], [JSON.stringify(["owner", "order"])]); assert.match(calls[2][0], /FOR UPDATE/); assert.match(calls[3][0], /^INSERT INTO orders/); assert.match(calls[4][0], /FOR UPDATE/); assert.equal(calls.at(-1)[0], "COMMIT"); assert.equal(h.release.mock.calls.length, 1);
});
it.each(["BEGIN", "SELECT player_id", "INSERT INTO orders"])("rolls back and releases on confirmed write failure at %s", async prefix => {
  const marker = Error("synthetic write failure"); h.query.mockImplementation(async sql => { if (sql.startsWith(prefix)) throw marker; return { rows: [] }; });
  await assert.rejects(savePmGtcConfirmedResult("owner", result()), e => e === marker); assert.equal(h.query.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.release.mock.calls.length, 1);
});
it("retains rollback-error precedence and unconditional release", async () => {
  const first = Error("first"), rollback = Error("rollback"); h.query.mockImplementation(async sql => { throw sql === "ROLLBACK" ? rollback : first; });
  await assert.rejects(savePmGtcConfirmedResult("owner", result()), e => e === rollback); assert.equal(h.release.mock.calls.length, 1);
});
it("keeps connect failures outside transaction cleanup", async () => {
  const marker = Error("connect"); h.connect.mockRejectedValue(marker); await assert.rejects(savePmGtcConfirmedResult("owner", result()), e => e === marker); assert.equal(h.query.mock.calls.length, 0); assert.equal(h.release.mock.calls.length, 0);
});
it("does not create a zero-fill order without an accepted original", async () => {
  const input = result(); input.financial.pmShares = 0; await savePmGtcConfirmedResult("owner", input);
  assert.equal(h.query.mock.calls.some(c => c[0].startsWith("INSERT")), false); assert.equal(h.query.mock.calls.at(-1)[0], "COMMIT");
});
it("rejects cross-player ownership before writing", async () => {
  h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT player_id") ? [{ player_id: 10, provider: "Polymarket", raw: { pmGtcExecutionId: "execution" } }] : [] }));
  await assert.rejects(savePmGtcConfirmedResult("owner", result()), /其他账号/); assert.equal(h.query.mock.calls.some(c => c[0].startsWith("INSERT")), false);
});
it("keeps snapshot deduplication and fourteen parallel value arrays", async () => {
  const rows = [order({ money: 1 }), order({ money: 2, bet_money: "3.25", link: null, raw: { pmGtcExecutionId: "execution", pmSide: "buy", arbitrary: { raw: true } } })];
  h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT provider,raw") ? [{ provider: "Polymarket", raw: { pmGtcResultRevision: 1, pmGtcExecutionId: "execution" } }] : sql.includes("INSERT INTO orders") ? [{ id: 1, was_inserted: true }, { id: 2, was_inserted: false }] : [] }));
  assert.deepEqual(await _rdsUpsertOrders(h.pool, rows), [{ id: 1 }]); const args = h.query.mock.calls.find(c => c[0].includes("INSERT INTO orders"))[1]; assert.equal(args.length, 14); assert.deepEqual(args[2], ["ORDER"]); assert.deepEqual(args[3], [null]); assert.deepEqual(args[9], [3.25]); assert.deepEqual(args[10], [2]); assert.deepEqual(args[13][0].arbitrary, { raw: true });
});
it("rejects a missing legacy identity and releases before the wrapper returns false", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {}); h.query.mockResolvedValue({ rows: [] }); assert.equal(await upsertPmGtcOrders([order({ provider: "RAY" })]), false); assert.equal(h.query.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.release.mock.calls.length, 1); assert.equal(h.query.mock.calls.some(c => c[0].includes("INSERT")), false);
});
it("retains raw inserted-row fields without publishing the marker", async () => {
  const nested = { raw: true }; h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT provider,raw") ? [{ provider: "Polymarket", raw: { pmGtcResultRevision: 1, pmGtcExecutionId: "execution" } }] : sql.includes("INSERT INTO orders") ? [{ id: 1, nested, was_inserted: true }] : [] }));
  const inserted = await _rdsUpsertOrders(h.pool, [order()]); assert.equal(inserted[0].nested, nested); assert(!Object.hasOwn(inserted[0], "was_inserted"));
});
it("preserves empty batch gates before connecting", async () => {
  assert.deepEqual(await _rdsUpsertOrders(h.pool, []), []); assert.equal(await upsertPmGtcOrders([]), false); assert.equal(h.connect.mock.calls.length, 0);
});
