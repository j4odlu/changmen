import assert from "node:assert/strict";
import { beforeEach, afterEach, it, vi } from "vitest";
const state = vi.hoisted(() => ({ query: vi.fn(), pool: null }));
vi.mock("./common.js", () => ({ getPgPool: () => state.pool }));
import * as money from "./money_log_store.js";
import * as observations from "./order_observation_store.js";
import * as routing from "./orderModes/read.js";
import { listPmGtcClientImport } from "./orderModes/gtc/pm_gtc_client_import.js";
beforeEach(() => { state.query.mockReset(); state.query.mockResolvedValue({ rows: [], rowCount: 0 }); state.pool = { query: state.query }; });
afterEach(() => vi.restoreAllMocks());
it("retains mode filtering and count-before-page query order", async () => {
  const rows = [{ order_id: "synthetic" }]; state.query.mockResolvedValueOnce({ rows: [{ n: 5 }] }).mockResolvedValueOnce({ rows });
  const result = await routing.fetchOrdersByExecutionPage("2026-12-04", 7, "FOK", [{ order_id: "anchor" }], "2", 9000);
  assert.equal(result.rows, rows); assert.equal(result.total, 5); const [count, page] = state.query.mock.calls;
  assert.match(count[0], /^SELECT COUNT/); assert.match(page[0], /LIMIT \$6 OFFSET \$7/); assert.equal(page[1][0], "7"); assert.equal(page[1][3], false); assert.deepEqual(page[1].slice(-2), [5000, 5000]);
});
it("keeps routing defaults and missing database behavior", async () => {
  state.pool = null; assert.deepEqual(await routing.fetchOrdersByExecutionPage("bad", "owner", "GTC", []), { rows: [], total: 0 }); assert.deepEqual(await routing.fetchOrderExecutionIdentities("owner"), []); assert.equal(state.query.mock.calls.length, 0);
});
it("preserves raw execution record references", async () => {
  const record = { id: "synthetic" }; state.query.mockResolvedValue({ rows: [{ record }] });
  assert.equal((await routing.fetchOrderExecutionIdentities(7))[0], record); assert.deepEqual(state.query.mock.calls[0][1], ["7"]);
});
it("retains distinct strict and lenient identity read errors", async () => {
  const marker = Object.assign(Error("offline"), { code: "08006" }); state.query.mockRejectedValue(marker);
  assert.deepEqual(await routing.fetchOrderExecutionIdentities(7), []); await assert.rejects(routing.fetchOrderExecutionIdentities(7, { strict: true }), e => e === marker);
  marker.code = "42P01"; assert.deepEqual(await routing.fetchOrderExecutionIdentities(7, { strict: true }), []);
});
it("only suppresses the specifically missing legacy history relation", async () => {
  const marker = Object.assign(Error('relation "other_table" does not exist'), { code: "42P01" }); state.query.mockRejectedValue(marker);
  await assert.rejects(listPmGtcClientImport(7), e => e === marker); marker.message = 'relation "pm_gtc_executions" does not exist'; assert.deepEqual(await listPmGtcClientImport(7), []);
});
it("acknowledges observation payloads only after successful insertion", async () => {
  vi.spyOn(Date, "now").mockReturnValue(123); const events = [{ eventId: "e", occurredAt: 1 }];
  state.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ event_id: "e" }] }); assert.deepEqual(await observations.insertOrderObservations(7, events), ["e"]);
  assert.deepEqual(state.query.mock.calls.map(c => c[1]), [[7, JSON.stringify(events), 123], [7, JSON.stringify(events)]]);
  const marker = Error("insert failure"); state.query.mockReset().mockRejectedValue(marker); await assert.rejects(observations.insertOrderObservations(7, events), e => e === marker); assert.equal(state.query.mock.calls.length, 1);
});
it("keeps diagnostic cap plus one and receivedAt projection", async () => {
  const nested = {}; state.query.mockResolvedValue({ rows: [{ event: { receivedAt: -1, nested }, received_at: "12" }, { event: {}, received_at: 13 }] });
  const result = await observations.fetchOrderObservations(7, 0, 1, [], { eventId: "event" });
  assert.equal(result.truncated, true); assert.equal(result.events.length, 1); assert.equal(result.events[0].receivedAt, 12); assert.equal(result.events[0].nested, nested); assert.deepEqual(state.query.mock.calls[0][1], [7, 0, 2, "[]", null, null, "event"]);
});
it("keeps diagnostic fallback even for malformed selectors", async () => {
  assert.deepEqual(await observations.fetchOrderObservations(7, 1, 20, [], null), { status: "unavailable", events: [], truncated: false }); assert.equal(state.query.mock.calls.length, 0);
});
it("preserves optional money log owner filters and returned row identity", async () => {
  const row = { id: 1, money: "3.5" }; state.query.mockResolvedValue({ rows: [row] }); assert.equal((await money.fetchMoneyLogsByPlayer("9", 7))[0], row); assert.deepEqual(state.query.mock.calls[0][1], [9, "7"]);
  assert.equal(await money.fetchMoneyLogById("1", 7), row); assert.deepEqual(state.query.mock.calls[1][1], [1, "7"]);
});
it("preserves month aggregate user precedence and array filters", async () => {
  await money.fetchMoneyLogsForMonthAggregate("2026-12", 7, [8, 9]); assert.equal(state.query.mock.calls[0][1].at(-1), "7");
  await money.fetchMoneyLogsForMonthAggregate("2026-12", null, [8, 9]); assert.deepEqual(state.query.mock.calls[1][1].at(-1), [8, 9]); assert.match(state.query.mock.calls[1][0], /ANY\(\$3::uuid\[\]\)/);
});
it("keeps money write conversion defaults and both clock reads", async () => {
  let reads = 0; vi.spyOn(Date, "now").mockImplementation(() => 100 + ++reads); const saved = { id: 2 }; state.query.mockResolvedValue({ rows: [saved] });
  assert.equal(await money.upsertMoneyLog({ user_id: 7, player_id: "9", money: "bad", is_auto: "2", create_at: 0 }), saved);
  assert.equal(reads, 2); assert.deepEqual(state.query.mock.calls[0][1], ["7", 9, "Recharge", 0, "CNY", "", 1, 101, 101]);
});
it("keeps ID upsert and raw precision without extra rounding", async () => {
  await money.upsertMoneyLog({ id: "4", user_id: "owner", player_id: 9, money: "1.234567", type: "Withdraw", currency: "USDT", create_at: 12, updated_at: 13 });
  const [sql, args] = state.query.mock.calls[0]; assert.match(sql, /ON CONFLICT \(id\) DO UPDATE/); assert.deepEqual(args, [4, "owner", 9, "Withdraw", 1.234567, "USDT", "", 0, 12, 13]);
});
it("retains money write guards and failure swallowing", async () => {
  assert.equal(await money.upsertMoneyLog({ user_id: "owner" }), null); assert.equal(state.query.mock.calls.length, 0);
  vi.spyOn(console, "warn").mockImplementation(() => {}); state.query.mockRejectedValue(Error("offline")); assert.equal(await money.upsertMoneyLog({ user_id: "owner", player_id: 9 }), null);
});
it("keeps deletion user scope, rowCount semantics and raw invalid guards", async () => {
  state.query.mockResolvedValue({ rows: [], rowCount: 1 }); assert.equal(await money.deleteMoneyLogById(4, 7), true); assert.deepEqual(state.query.mock.calls[0][1], [4, "7"]);
  assert.equal(await money.deleteMoneyLogsByPlayer("9", " owner "), true); assert.deepEqual(state.query.mock.calls[1][1], [9, "owner"]);
  assert.equal(await money.deleteMoneyLogsByPlayer(9, ""), false); assert.equal(await money.deleteMoneyLogById(0, 7), false); assert.equal(state.query.mock.calls.length, 2);
});
it("keeps read and delete fallback results on query failures", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {}); state.query.mockRejectedValue(Error("offline"));
  assert.deepEqual(await money.fetchMoneyLogsForMonthAggregate("2026-12", 7), []); assert.deepEqual(await money.fetchMoneyLogsByPlayer(9, 7), []); assert.equal(await money.fetchMoneyLogById(4, 7), null); assert.deepEqual(await money.fetchAllMoneyLogs(), []); assert.equal(await money.deleteMoneyLogById(4, 7), false); assert.equal(await money.deleteMoneyLogsByPlayer(9, 7), false);
});
