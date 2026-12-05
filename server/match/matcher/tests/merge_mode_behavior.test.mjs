import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("merge mode fixture"), load: vi.fn(), set: vi.fn() }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; };
vi.mock("@changmen/db", () => ({ isPlatformMatchRowFullyIdMapped: row => { call("mapped", row); return row.mapped; }, resolvePlatformMatchTeamId: (row, side, gc) => { call("teamId", row, side, gc); return row[side + "_id"]; } }));
vi.mock("@changmen/match-identity", () => ({ PROVIDER_PRIORITY: { OB: 10, RAY: 9, PB: 8 }, classifyMergeBasis: (...args) => { call("basis", ...args); return h.state.basis; }, setTeamPlugin: plugin => { call("set", plugin); return h.set(plugin); } }));
vi.mock("@changmen/team-resolver/team_db", () => ({ loadAndCreatePlugin: (...args) => { call("load", ...args); return h.load(...args); } }));
beforeEach(() => { vi.resetModules(); h.trace = []; h.state = { basis: "name" }; h.load.mockReset().mockResolvedValue({ lookupById: () => "1" }); h.set.mockReset(); vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());
const load = () => import("../ui/merge_mode.ts");
const row = (platform = "OB", extra = {}) => ({ platform, source_match_id: platform, home: "Alpha", away: "Beta", home_id: "h", away_id: "a", game: { code: "cs2" }, ...extra });
const names = () => h.trace.map(row => row[0]);
it("uses own positive finite locks when all live platform rows are absent", async () => {
  const m = await load(); assert.deepEqual(m.classifyClientMatchMergeMode({ matchs: { OB: "gone" } }, {}, {}), { mode: "unknown", label: "未知", platforms: 0, refPlat: null }); assert.deepEqual(m.classifyClientMatchMergeMode({ home_gb_team_id: "1", away_gb_team_id: "2" }, {}, {}), { mode: "id", label: "平台 ID", platforms: 0, refPlat: null }); assert.deepEqual(names(), []);
});
it("rejects zero, negative, missing and nonfinite canonical locks", async () => {
  const m = await load(); for (const id of [0, -1, "", undefined, NaN, Infinity, "bad"]) assert.equal(m.classifyClientMatchMergeMode({ home_gb_team_id: id, away_gb_team_id: 2 }, {}, {}).mode, "unknown");
});
it("uses the first numerically equivalent source row and skips missing links", async () => {
  const m = await load(), first = row("OB", { source_match_id: 1, mapped: true }); assert.deepEqual(m.classifyClientMatchMergeMode({ matchs: { OB: "1", RAY: "gone" } }, { OB: [first, row("OB", { source_match_id: "1", mapped: false })] }, {}), { mode: "id", label: "平台 ID", platforms: 1, refPlat: "OB" }); assert.equal(h.trace[0][1], first);
});
it("selects reference platform by priority without reordering the input", async () => {
  const m = await load(), ray = row("RAY", { mapped: true }), ob = row("OB", { mapped: true }), rows = Object.freeze([ray, ob]); const output = m.classifyClientMatchMergeMode({ matchs: { RAY: "RAY", OB: "OB" } }, { RAY: [rows[0]], OB: [rows[1]] }, {}); assert.equal(output.refPlat, "OB"); assert.deepEqual(rows, [ray, ob]); assert.deepEqual(h.trace.map(entry => entry[1]), [ray, ob]);
});
it("retains link order for equal priority platforms", async () => {
  const m = await load(); assert.equal(m.classifyClientMatchMergeMode({ matchs: { Z: "Z", Y: "Y" } }, { Z: [row("Z")], Y: [row("Y")] }, {}).refPlat, "Z");
});
it("short-circuits explicit team-map checks and never calls plugin classification", async () => {
  const m = await load(); m.classifyClientMatchMergeMode({ matchs: { OB: "OB", RAY: "RAY" } }, { OB: [row("OB", { mapped: false })], RAY: [row("RAY", { mapped: true })] }, {}); assert.deepEqual(names(), ["mapped"]);
});
it("evaluates plugin classifications for every row before checking their result", async () => {
  const m = await load(); m.classifyClientMatchMergeMode({ matchs: { OB: "OB", RAY: "RAY" } }, { OB: [row()], RAY: [row("RAY")] }); assert.deepEqual(names(), ["basis", "basis"]);
});
it("qualifies PB IDs with the game slug before passing them to the plugin", async () => {
  const m = await load(); h.state.basis = "id"; const output = m.classifyClientMatchMergeMode({ matchs: { PB: "PB" } }, { PB: [row("PB", { source_game_id: "dota2", game: { code: "dota2" }, home_id: "alpha", away_id: "beta" })] }); assert.equal(output.mode, "id"); assert.deepEqual(h.trace[0].slice(1), ["Alpha", "Beta", "dota2", { provider: "PB", homeId: "alpha@dota-2", awayId: "beta@dota-2" }]);
});
it("requires two linked rows for the canonical-lock fallback", async () => {
  const m = await load(), cm = { home_gb_team_id: 1, away_gb_team_id: 2, matchs: { OB: "OB" } }; assert.equal(m.classifyClientMatchMergeMode(cm, { OB: [row()] }, {}).mode, "name"); assert(!names().includes("teamId"));
});
it("allows two rows with platform IDs to use existing canonical locks", async () => {
  const m = await load(); const result = m.classifyClientMatchMergeMode({ home_gb_team_id: 1, away_gb_team_id: 2, matchs: { OB: "OB", RAY: "RAY" } }, { OB: [row()], RAY: [row("RAY")] }, {}); assert.equal(result.mode, "id"); assert.deepEqual(names(), ["mapped", "teamId", "teamId", "teamId", "teamId"]);
});
it("still evaluates the lock fallback even when the explicit mapping succeeded", async () => {
  const m = await load(); m.classifyClientMatchMergeMode({ home_gb_team_id: 1, away_gb_team_id: 2, matchs: { OB: "OB", RAY: "RAY" } }, { OB: [row("OB", { mapped: true })], RAY: [row("RAY", { mapped: true })] }, {}); assert.deepEqual(names(), ["mapped", "mapped", "teamId", "teamId", "teamId", "teamId"]);
});
it("does not resolve away or later rows after a missing home platform ID", async () => {
  const m = await load(); assert.equal(m.classifyClientMatchMergeMode({ home_gb_team_id: 1, away_gb_team_id: 2, matchs: { OB: "OB", RAY: "RAY" } }, { OB: [row("OB", { home_id: "" })], RAY: [row("RAY")] }, {}).mode, "name"); assert.deepEqual(names(), ["mapped", "teamId"]);
});
it("returns one cached promise for concurrent plugin requests", async () => {
  const m = await load(), a = m.getTeamPlugin(), b = m.getTeamPlugin(); assert.equal(a, b); const plugin = await a; assert.equal(await m.getTeamPlugin(), plugin); assert.equal(h.load.mock.calls.length, 1); assert.equal(h.set.mock.calls.length, 1);
});
it("caches a null fallback after a plugin load failure until reset", async () => {
  const m = await load(); h.load.mockRejectedValueOnce(h.marker); assert.equal(await m.getTeamPlugin(), null); assert.equal(await m.getTeamPlugin(), null); assert.equal(h.load.mock.calls.length, 1); assert.deepEqual(h.set.mock.calls, [[null]]); m.resetMatcherUiTeamPlugin(); assert.notEqual(await m.getTeamPlugin(), null); assert.equal(h.load.mock.calls.length, 2);
});
it("reset invalidates only the promise cache without clearing the installed plugin", async () => {
  const m = await load(); const plugin = await m.getTeamPlugin(); h.set.mockClear(); m.resetMatcherUiTeamPlugin(); assert.equal(h.set.mock.calls.length, 0); assert.equal(await m.getTeamPlugin(), plugin); assert.equal(h.load.mock.calls.length, 2);
});
it("handles a setter failure through the existing warning and null fallback", async () => {
  const m = await load(); h.set.mockImplementationOnce(() => { throw h.marker; }); assert.equal(await m.getTeamPlugin(), null); assert.deepEqual(h.set.mock.calls.map(call => call[0] === null), [false, true]); assert.equal(console.warn.mock.calls.length, 1);
});
it("preserves the cached rejection for a null thrown load and its secondary message error", async () => {
  const m = await load(); h.load.mockRejectedValueOnce(null); const pending = m.getTeamPlugin(); await assert.rejects(pending, TypeError); assert.equal(m.getTeamPlugin(), pending); assert.equal(h.set.mock.calls.length, 0);
});
it("loads the plugin even when enriching an empty or missing list", async () => {
  const m = await load(); assert.deepEqual(await m.enrichClientMatchesMergeMode(null, {}), []); assert.deepEqual(await m.enrichClientMatchesMergeMode([], {}), []); assert.equal(h.load.mock.calls.length, 1);
});
it("skips plugin loading for truthy explicit team maps and replaces only merge_mode", async () => {
  const m = await load(), meta = {}, cm = Object.freeze({ id: 1, matchs: {}, metadata: meta, merge_mode: "old" }); const result = await m.enrichClientMatchesMergeMode(Object.freeze([cm, cm]), {}, {}); assert.notEqual(result[0], cm); assert.notEqual(result[0], result[1]); assert.equal(result[0].metadata, meta); assert.equal(cm.merge_mode, "old"); assert.deepEqual(result[0].merge_mode, { mode: "unknown", label: "未知", platforms: 0, refPlat: null }); assert.equal(h.load.mock.calls.length, 0);
});
it("retains sparse arrays and symbol metadata during enrichment", async () => {
  const m = await load(), symbol = Symbol("meta"), input = Array(2); input[1] = { [symbol]: {}, matchs: {} }; const result = await m.enrichClientMatchesMergeMode(input, {}, {}); assert.equal(result.length, 2); assert.equal(0 in result, false); assert.equal(result[1][symbol], input[1][symbol]);
});
it("propagates classifier failure after earlier rows have already been inspected", async () => {
  const m = await load(), first = row("OB", { mapped: true }), second = row("RAY"); Object.defineProperty(second, "mapped", { get() { throw h.marker; } }); await assert.rejects(m.enrichClientMatchesMergeMode([{ matchs: { OB: "OB" } }, { matchs: { RAY: "RAY" } }], { OB: [first], RAY: [second] }, {}), error => error === h.marker); assert.deepEqual(names(), ["mapped", "mapped"]);
});
it("keeps source-ID getters for each comparison rather than building a new index", async () => {
  const m = await load(); let reads = 0; m.classifyClientMatchMergeMode({ matchs: { OB: "x" } }, { OB: [{ get source_match_id() { reads++; return "none"; } }, row("OB", { source_match_id: "x" })] }, {}); assert.equal(reads, 1);
});
