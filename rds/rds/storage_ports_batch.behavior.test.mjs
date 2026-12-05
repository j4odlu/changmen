import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const state = vi.hoisted(() => ({ pool: null, query: vi.fn() }));
vi.mock("./common.js", () => ({ getPgPool: () => state.pool }));
beforeEach(() => { vi.resetModules(); state.query.mockReset(); state.query.mockResolvedValue({ rows: [] }); state.pool = { query: state.query }; });
const submission = () => import("./pm_submission_store.js");
const history = () => import("./pm_prematch_store.js");
const dashboard = () => import("./value_signals_store.js");
const columns = () => import("./team_venue_maps_cols.js");
const settlement = () => import("./orderModes/gtc/pm_gtc_settlement.js");
const hash = `0x${"a".repeat(64)}`;
it("keeps submission owner and ID gates ahead of pool access", async () => {
  const { fetchPmSubmissionLogs } = await submission(); state.pool = null;
  assert.deepEqual(await fetchPmSubmissionLogs("", hash), []); assert.deepEqual(await fetchPmSubmissionLogs("owner", "bad"), []);
  await assert.rejects(fetchPmSubmissionLogs("owner", hash), /数据库不可用/); assert.equal(state.query.mock.calls.length, 0);
});
it("retains owner isolation and submission log row references", async () => {
  const { fetchPmSubmissionLogs } = await submission(), rows = [{ title: "synthetic", data: "{}" }]; state.query.mockResolvedValue({ rows });
  assert.equal(await fetchPmSubmissionLogs(7, hash), rows); const [sql, args] = state.query.mock.calls[0];
  assert.match(sql, /user_id = \$1/); assert.match(sql, /LIMIT 21/); assert.deepEqual(args, [7, `%${hash}%`]);
});
it("keeps schema DDL ordered and propagates first-write failure", async () => {
  const { ensurePmPrematchSchema } = await history(); await ensurePmPrematchSchema();
  assert.match(state.query.mock.calls[0][0], /CREATE TABLE IF NOT EXISTS/); assert.match(state.query.mock.calls[1][0], /CREATE INDEX IF NOT EXISTS/);
  state.query.mockReset(); const marker = Error("synthetic DDL failure"); state.query.mockRejectedValue(marker);
  await assert.rejects(ensurePmPrematchSchema(), error => error === marker); assert.equal(state.query.mock.calls.length, 1);
});
it("keeps history ID string conversion deduplication and raw snapshot identity", async () => {
  const { fetchPmPrematchPrices } = await history(), snapshot = { status: "pending" }; state.query.mockResolvedValue({ rows: [{ token_id: "a", snapshot }] });
  const result = await fetchPmPrematchPrices(["a", "a", 0, null, undefined, ""]);
  assert.equal(result.a, snapshot); assert.deepEqual(state.query.mock.calls[0][1], [["a", "0", "null", "undefined"]]);
});
it("keeps rollout-only history error suppression", async () => {
  const { fetchPmPrematchPrices } = await history(), marker = Object.assign(Error("missing table"), { code: "42P01" });
  state.query.mockRejectedValue(marker); assert.deepEqual(await fetchPmPrematchPrices(["a"]), {});
  marker.code = "23505"; await assert.rejects(fetchPmPrematchPrices(["a"]), error => error === marker);
});
it("keeps missing-pool checks ahead of the empty history write shortcut", async () => {
  const { writePmPrematchPrices } = await history(); state.pool = null; await assert.rejects(writePmPrematchPrices([]), /数据库不可用/);
  state.pool = { query: state.query }; await writePmPrematchPrices([]); assert.equal(state.query.mock.calls.length, 0);
});
it("preserves serialized history records and stale-write SQL guard", async () => {
  const { writePmPrematchPrices } = await history(), records = [{ tokenId: "synthetic", cutoff: 1, checkedAt: 2, nested: { raw: true } }];
  await writePmPrematchPrices(records); const [sql, params] = state.query.mock.calls[0];
  assert.match(sql, /pm_prematch_prices.checked_at <= EXCLUDED.checked_at/); assert.deepEqual(params, [JSON.stringify(records)]);
});
it("captures dashboard pool availability when the reader is created", async () => {
  const { createValueSignalDashboardReader } = await dashboard(); state.pool = null; const unavailable = createValueSignalDashboardReader(); state.pool = { query: state.query };
  assert.deepEqual(await unavailable(), { dbAvailable: false, signals: [], stats: [], platformDist: [] }); assert.equal(state.query.mock.calls.length, 0);
});
it("starts all three dashboard queries together and retains row array identity", async () => {
  const { createValueSignalDashboardReader } = await dashboard(), releases = [], rows = [[], [], []];
  state.query.mockImplementation(() => new Promise(resolve => releases.push(resolve))); const pending = createValueSignalDashboardReader()(); assert.equal(releases.length, 3);
  releases.forEach((resolve, index) => resolve({ rows: rows[index] })); const result = await pending;
  assert.equal(result.signals, rows[0]); assert.equal(result.stats, rows[1]); assert.equal(result.platformDist, rows[2]);
});
it("keeps dashboard missing-table fallback and propagates other errors", async () => {
  const { createValueSignalDashboardReader } = await dashboard(), marker = Object.assign(Error("missing table"), { code: "42P01" });
  state.query.mockRejectedValue(marker); assert.equal((await createValueSignalDashboardReader()()).dbAvailable, false);
  marker.code = "08006"; await assert.rejects(createValueSignalDashboardReader()(), error => error === marker);
});
it("prefers modern team column and caches only a successful result", async () => {
  const { resolveVenueTeamIdColumn } = await columns(); state.query.mockResolvedValue({ rows: [{ column_name: "venue_id" }, { column_name: "venue_team_id" }] });
  assert.equal(await resolveVenueTeamIdColumn(), "venue_team_id"); state.pool = null;
  assert.equal(await resolveVenueTeamIdColumn(), "venue_team_id"); assert.equal(state.query.mock.calls.length, 1);
});
it("retries failed team column detection without poisoning the cache", async () => {
  const { resolveVenueTeamIdColumn } = await columns(); await assert.rejects(resolveVenueTeamIdColumn(), /缺少/);
  state.query.mockResolvedValue({ rows: [{ column_name: "venue_id" }] }); assert.equal(await resolveVenueTeamIdColumn(), "venue_id"); assert.equal(state.query.mock.calls.length, 2);
});
it("preserves team ID alias precedence including numeric zero", async () => {
  const { readVenueTeamId } = await columns(); assert.equal(readVenueTeamId({ venue_team_id: 0, venue_id: "old" }), "0"); assert.equal(readVenueTeamId({ venue_team_id: "", venue_id: "old" }), "old"); assert.equal(readVenueTeamId(null), "");
});
it("keeps settlement owner and original order lock parameters", async () => {
  const { syncPmGtcSettledOrderFinancials } = await settlement(); assert.deepEqual(await syncPmGtcSettledOrderFinancials(state.pool, 7, 9, "ORDER", "execution"), []);
  const [sql, params] = state.query.mock.calls[0]; assert.match(sql, /FOR UPDATE/); assert.deepEqual(params, [7, 9, "ORDER", "execution"]);
});
it("keeps settlement updates sequential and returns original updated row references", async () => {
  const { syncPmGtcSettledOrderFinancials } = await settlement(), row = id => ({ id, bet_money: 33.915, money: 999, status: "Win", raw: { pmGtcExecutionId: "execution", pmGtcBuyShares: 10, pmGtcBuyCost: 5.1 } }), one = { id: 1 }, two = { id: 2 };
  state.query.mockResolvedValueOnce({ rows: [row(1), row(2)] }).mockResolvedValueOnce({ rows: [one] }).mockResolvedValueOnce({ rows: [two] });
  const result = await syncPmGtcSettledOrderFinancials(state.pool, 7, 9, "ORDER", "execution");
  assert.equal(result[0], one); assert.equal(result[1], two); assert.equal(state.query.mock.calls[1][1][4], "Win"); assert.equal(state.query.mock.calls[2][1][0], 2);
});
it("does not open a transaction or retry a failed settlement update", async () => {
  const { syncPmGtcSettledOrderFinancials } = await settlement(), marker = Error("synthetic update failure");
  state.query.mockResolvedValueOnce({ rows: [{ id: 1, bet_money: 33.915, raw: { pmGtcExecutionId: "execution", pmGtcBuyShares: 10, pmGtcBuyCost: 5.1 } }] }).mockRejectedValue(marker);
  await assert.rejects(syncPmGtcSettledOrderFinancials(state.pool, 7, 9, "ORDER", "execution"), e => e === marker); assert.equal(state.query.mock.calls.length, 2);
});
