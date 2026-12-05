import assert from "node:assert/strict";
import { beforeEach, afterEach, it, vi } from "vitest";
import { createGtcExecution } from "@changmen/shared/pm_gtc";
const h = vi.hoisted(() => ({ pool: null, poolQuery: vi.fn(), query: vi.fn(), connect: vi.fn(), release: vi.fn() }));
vi.mock("../../common.js", () => ({ getPgPool: () => h.pool }));
const plan = { shares: "10", orderHash: "hash", originalPmLeg: "A", playerId: 9, otherPlayerId: 10, otherProvider: "RAY", linkId: 100 };
const input = () => ({ id: "execution", owner: "owner", walletKey: "wallet", maker: "maker", plan });
const row = () => createGtcExecution("execution", "owner", "wallet", "maker", plan, 1);
const load = () => import("./pm_gtc_store.js");
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); h.poolQuery.mockReset().mockResolvedValue({ rows: [] }); h.query.mockReset().mockResolvedValue({ rows: [] }); h.connect.mockReset().mockResolvedValue({ query: h.query, release: h.release }); h.pool = { query: h.poolQuery, connect: h.connect }; });
afterEach(() => vi.restoreAllMocks());
it("keeps both history reads free of schema writes", async () => {
  const api = await load(), record = row(); h.poolQuery.mockResolvedValue({ rows: [{ record }] });
  assert.equal((await api.listPmGtc("owner", 42))[0], record); assert.equal((await api.listPmGtcByIds("owner", ["execution", "execution"]))[0], record);
  assert(h.poolQuery.mock.calls.every(([sql]) => sql.startsWith("SELECT"))); assert.deepEqual(h.poolQuery.mock.calls[1][1], ["owner", ["execution"]]); assert.equal(h.connect.mock.calls.length, 0);
});
it.each([0, -1, "42", NaN, 1.5])("keeps invalid bet-row guard before pool access %s", async id => {
  const api = await load(); await assert.rejects(api.listPmGtc("owner", id), /盘口 ID/); assert.equal(h.poolQuery.mock.calls.length, 0);
});
it("shares schema initialization while concurrent creates wait", async () => {
  const api = await load(); let release; h.poolQuery.mockImplementation(() => new Promise(resolve => { release = resolve; }));
  const first = api.createPmGtc(input()), second = api.createPmGtc({ ...input(), id: "other" }); assert.equal(h.poolQuery.mock.calls.length, 1); assert.equal(h.connect.mock.calls.length, 0);
  release({ rows: [] }); await Promise.all([first, second]); assert.equal(h.connect.mock.calls.length, 2); assert.equal(h.release.mock.calls.length, 2); assert.equal(h.poolQuery.mock.calls.length, 1);
});
it("clears failed schema initialization for the next create", async () => {
  const api = await load(), marker = Error("DDL failure"); h.poolQuery.mockRejectedValueOnce(marker);
  await assert.rejects(api.createPmGtc(input()), e => e === marker); assert.equal(h.connect.mock.calls.length, 0);
  await api.createPmGtc(input()); assert.equal(h.poolQuery.mock.calls.length, 2); assert.equal(h.connect.mock.calls.length, 1);
});
it("keeps existing creation idempotent without a second insert", async () => {
  const api = await load(), existing = row(); h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT record") ? [{ record: existing }] : [] }));
  assert.equal(await api.createPmGtc(input()), existing); assert.equal(h.query.mock.calls.some(([sql]) => sql.startsWith("INSERT")), false); assert.equal(h.query.mock.calls.at(-1)[0], "COMMIT");
});
it("rejects existing ownership conflicts before creating a replacement", async () => {
  const api = await load(); h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT record") ? [{ record: { ...row(), owner: "other" } }] : [] }));
  await assert.rejects(api.createPmGtc(input()), /身份冲突/); assert.equal(h.query.mock.calls.at(-1)[0], "ROLLBACK"); assert.equal(h.release.mock.calls.length, 1);
});
it("checks revision under lock before applying a command", async () => {
  const api = await load(); h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT record") ? [{ record: row() }] : [] }));
  await assert.rejects(api.mutatePmGtc("owner", "execution", 99, { kind: "authorize_pm" }), /禁止重放/); assert.deepEqual(h.query.mock.calls[2][1], ["execution", "owner"]); assert.equal(h.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE")), false); assert.equal(h.query.mock.calls.at(-1)[0], "ROLLBACK");
});
it("preserves counterpart identity write after the execution update", async () => {
  const api = await load(), existing = row(); existing.other.orderId = "ray-order"; existing.other.state = "accepted";
  h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT record") ? [{ record: existing }] : [] }));
  const changed = await api.mutatePmGtc("owner", "execution", 0, { kind: "authorize_pm" }); assert.equal(changed.pmAuthorized, true);
  const writes = h.query.mock.calls.filter(([sql]) => sql.startsWith("UPDATE")); assert.equal(writes.length, 2); assert.match(writes[0][0], /^UPDATE pm_gtc_executions/); assert.match(writes[1][0], /^UPDATE orders/); assert.deepEqual(writes[1][1], ["owner", 10, "RAY", "ray-order", 100, "execution"]);
});
it("does not locally authorize when storage or the connection is unavailable", async () => {
  const api = await load(); h.pool = null; await assert.rejects(api.mutatePmGtc("owner", "execution", 0, { kind: "authorize_pm" }), /不能降级为 FOK/);
  h.pool = { query: h.poolQuery, connect: h.connect }; const marker = Error("connection failure"); h.connect.mockRejectedValue(marker); await assert.rejects(api.createPmGtc(input()), e => e === marker); assert.equal(h.query.mock.calls.length, 0); assert.equal(h.release.mock.calls.length, 0);
});
it("preserves rollback-error precedence and connection release", async () => {
  const api = await load(), first = Error("write"), second = Error("rollback"); h.query.mockImplementation(async sql => { throw sql === "ROLLBACK" ? second : first; });
  await assert.rejects(api.mutatePmGtc("owner", "execution", 0, { kind: "authorize_pm" }), e => e === second); assert.equal(h.release.mock.calls.length, 1);
});
