import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], failAt: null, marker: Error("pipeline fixture"), drops: false, ended: false, terminal: false, bindings: null }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.failAt === name) throw h.marker; };
vi.mock("../ops/align_unmatched_to_client.ts", () => ({ alignUnmatchedToClientMatches: (...args) => { call("align", ...args); return { alignedById: 1, alignedByName: 0 }; }, buildExistingClientIdKeyIndex: (...args) => { call("index", ...args); return new Map([["key", 7]]); } }));
vi.mock("../compose/cluster/merge_clusters.ts", () => ({ MIN_PLATFORMS: 2, clusterByGbThenName: (...args) => { call("cluster", ...args); return [{ ID: 7, Matchs: { OB: "o", RAY: "r" }, Bets: [] }]; }, applyPlatformBindings: (list, ...args) => { call("bindings", list, ...args); return { list, skippedBindings: 2 }; } }));
vi.mock("../compose/ids/resolve_ids.ts", () => ({ resolveIdsDryRun: (list, ...args) => { call("dry", list, ...args); return list; }, resolveIdsForWrite: async (adapter, rows, ...args) => { call("writeIds", adapter, rows, ...args); return rows; } }));
vi.mock("../compose/ids/dedupe_rows.ts", () => ({ dedupeRowsById: list => { call("dedupe", list); return { list, mergedCount: 3 }; } }));
vi.mock("../compose/structure/resolve_structure.ts", () => ({ resolveMatchStructure: (...args) => call("structure", ...args) }));
vi.mock("../compose/sides/project_sources.ts", () => ({ projectList: (rows, ...args) => { call("project", rows, ...args); if (h.drops) for (const row of rows) row.Matchs = { OB: "o" }; return { locked: 1, unlocked: 0, reanchored: 0, omitEvents: 0 }; } }));
vi.mock("../compose/shape/live_shape.ts", () => ({ applyLiveShape: (...args) => call("shape", ...args), filterMultiPlatform: rows => { call("multi", rows); return rows.filter(row => Object.keys(row.Matchs || {}).length >= 2); } }));
vi.mock("../compose/shape/ended_filter.ts", () => ({
  buildPmSportByClientId: rows => { call("pm", rows); return new Map(); }, buildEndedAtByClientId: rows => { call("endedAt", rows); return new Map(); }, isClientMatchPmEnded: row => { call("terminal", row); return h.terminal; }, buildEndedPmSportByPolymarketLink: rows => { call("pmLink", rows); return new Map(); },
  filterActiveClientMatches: (list, context) => { call("end", list, context); return { list: h.ended ? [] : list, endedList: h.ended ? list : [], endedCount: h.ended ? list.length : 0 }; },
}));
vi.mock("../lib/match_lifecycle.ts", () => ({ matchingPlatformSources: (...args) => { call("sources", ...args); return args[0]; } }));
import { composeFromSnapshot, resolveAndProject, resolveMatchIdsForWrite, runEndPass, runMatchPass } from "../compose/pipeline.ts";
beforeEach(() => { h.trace = []; h.failAt = null; h.drops = false; h.ended = false; h.terminal = false; });
const snapshot = () => ({ matches: {}, bets: {}, timers: {}, clientRows: [{ id: 7 }], alignClientRows: [], platformOverrides: {} });
const row = (ID = 7, Matchs = { OB: "o", RAY: "r" }) => ({ ID, Matchs, Bets: [] });
const names = () => h.trace.map(call => call[0]);
it("composes sources, alignment, clustering and binding in their original order", () => {
  const out = composeFromSnapshot(snapshot()); assert.deepEqual(names(), ["sources", "align", "cluster", "bindings"]); assert.equal(out.alignStats.alignedById, 1); assert.equal(out.skippedBindings, 2); assert.equal(out.list, h.trace.at(-1)[1]);
});
it("uses nonempty align rows and otherwise falls back to client rows", () => {
  const s = snapshot(); composeFromSnapshot(s); assert.equal(h.trace.find(call => call[0] === "align")[2], s.clientRows); h.trace = []; s.alignClientRows = [{ id: 8 }]; composeFromSnapshot(s); assert.equal(h.trace.find(call => call[0] === "align")[2], s.alignClientRows);
});
it("keeps only active binding keys and preserves key spelling and list references", () => {
  const s = snapshot(), kept = [{ platform: "OB", source_match_id: "o" }]; s.clientRows.push({ id: 8, ended_at: 0 }, { id: 9, ended_at: "" }); s.platformBindingsByClientId = new Map([["07", kept], [8, []], [9, []], [99, []]]); composeFromSnapshot(s); const bindings = h.trace.find(call => call[0] === "bindings")[2]; assert.deepEqual([...bindings.keys()], ["07", 9]); assert.equal(bindings.get("07"), kept);
});
it("preserves empty binding maps by reference", () => {
  const s = snapshot(); s.platformBindingsByClientId = new Map(); composeFromSnapshot(s); assert.equal(h.trace.find(call => call[0] === "bindings")[2], s.platformBindingsByClientId);
});
it("venue-only composition bypasses alignment and stored bindings", () => {
  const s = snapshot(); s._fromVenuesOnly = true; s.platformBindingsByClientId = new Map([[7, []]]); const out = composeFromSnapshot(s); assert.deepEqual(names(), ["cluster", "bindings"]); assert.deepEqual(out.alignStats, { skipped: true, reason: "fromVenuesOnly" }); assert.equal(h.trace.at(-1)[2], null); assert.deepEqual(h.trace[0][2], []);
});
it("executes Match stages in order without calling End", () => {
  const rows = [row()], out = runMatchPass(rows, snapshot()); assert.deepEqual(names(), ["sources", "index", "dry", "dedupe", "structure", "project", "shape", "multi"]); assert.equal(out.info[0], rows[0]); assert.equal(out.mergedDuplicateIds, 3); assert.deepEqual([...out.processedActiveIds], [7]); assert.equal(out.preEndedCount, 1);
});
it("filters single-venue rows before structure unless explicitly preserving an active existing match", () => {
  const s = snapshot(), rows = [row(7, { OB: "o" }), row(8, { OB: "other" })]; assert.equal(runMatchPass(rows, s).info.length, 0); h.trace = []; const out = runMatchPass(rows, s, { allowExistingSingle: true }); assert.deepEqual(out.info.map(row => row.ID), [7]);
});
it("requires exact true for preserving existing single-venue matches", () => {
  assert.equal(runMatchPass([row(7, { OB: "o" })], snapshot(), { allowExistingSingle: "true" }).info.length, 0);
});
it("rechecks platform count after projection and shape", () => {
  h.drops = true; assert.equal(runMatchPass([row()], snapshot()).info.length, 0); h.trace = []; assert.equal(runMatchPass([row()], snapshot(), { allowExistingSingle: true }).info.length, 1);
});
it("does not preserve a single source on an ended existing ID", () => {
  const s = snapshot(); s.clientRows[0].ended_at = false; assert.equal(runMatchPass([row(7, { OB: "o" })], s, { allowExistingSingle: true }).info.length, 0);
});
it("venue-only Match forces reanchor, disables sticky orientation and ignores overrides", () => {
  const s = snapshot(); s.platformOverrides = { 7: { OB: "force_reversed" } }; runMatchPass([row()], s, { fromVenuesOnly: true, stickyOrientation: true, forceReanchorOrientation: false }); const ctx = h.trace.find(call => call[0] === "project")[2]; assert.equal(ctx.forceReanchorOrientation, true); assert.equal(ctx.stickyOrientation, false); assert.deepEqual(ctx.platformOverrides, {}); assert.deepEqual(ctx.existingClientRows, []); assert.equal(names().includes("index"), false);
});
it("End builds lifecycle and PM maps before partitioning with original inputs", () => {
  const s = snapshot(), rows = [row()]; h.terminal = true; const out = runEndPass(rows, s); assert.deepEqual(names(), ["pm", "endedAt", "terminal", "pmLink", "end"]); const ctx = h.trace.at(-1)[2]; assert.equal(ctx.platformMatches, s.matches); assert.equal(ctx.timersByProvider, s.timers); assert(ctx.endedAtByClientId.has(7)); assert.equal(out.info, rows);
});
it("venue-only End ignores all stored lifecycle and PM rows", () => {
  runEndPass([row()], snapshot(), { fromVenuesOnly: true }); assert.deepEqual(names(), ["end"]); const ctx = h.trace[0][2]; assert.equal(ctx.pmSportByClientId.size, 0); assert.equal(ctx.endedAtByClientId.size, 0);
});
it("returns the original ID list when the adapter is absent", async () => {
  const rows = [row(-1)]; assert.equal(await resolveMatchIdsForWrite(rows, snapshot(), { fromVenuesOnly: true }), rows); assert.equal(h.trace.length, 0);
});
it("keeps the empty-list early return ahead of the venue-only write rejection", async () => {
  const rows = []; assert.equal(await resolveMatchIdsForWrite(rows, snapshot(), { adapter: {}, fromVenuesOnly: true }), rows); assert.equal(h.trace.length, 0);
});
it("rejects venue-only insertion before building an index or touching the adapter", async () => {
  await assert.rejects(resolveMatchIdsForWrite([row()], snapshot(), { adapter: {}, fromVenuesOnly: true }), /禁止写库/); assert.equal(h.trace.length, 0);
});
it("strips temporary IDs from copied rows but shares existing positive-ID rows", async () => {
  const positive = row("7"), negative = row(-1), zero = row(0), invalid = row("bad"), rows = [positive, negative, zero, invalid], index = new Map(); await resolveMatchIdsForWrite(rows, snapshot(), { adapter: {}, existingIdKeyIndex: index }); const passed = h.trace.find(call => call[0] === "writeIds"); assert.equal(passed[2][0], positive); for (let i = 1; i < 4; i++) { assert.notEqual(passed[2][i], rows[i]); assert(!Object.hasOwn(passed[2][i], "ID")); assert.equal(passed[2][i].Matchs, rows[i].Matchs); } assert.equal(passed[3].existingIdKeyIndex, index); assert.equal(names().includes("index"), false);
});
it("the compatibility wrapper inserts only rows surviving End", async () => {
  h.ended = true; const out = await resolveAndProject([row()], snapshot(), { allowInsert: true, adapter: {} }); assert.deepEqual(out.info, []); assert.equal(out.endedRows.length, 1); assert.equal(out.preEndedCount, 1); assert.equal(names().includes("writeIds"), false);
});
it("the compatibility wrapper forwards the Match index to insertion", async () => {
  const out = await resolveAndProject([row()], snapshot(), { allowInsert: true, adapter: {} }); assert.equal(out.info.length, 1); assert.equal(names().filter(name => name === "index").length, 1); assert.deepEqual([...h.trace.find(call => call[0] === "writeIds")[3].existingIdKeyIndex], [["key", 7]]);
});
it("preserves partial effects and stops the next stage after a failure", async () => {
  h.failAt = "project"; assert.throws(() => runMatchPass([row()], snapshot()), value => value === h.marker); assert.equal(names().includes("shape"), false); h.trace = []; h.failAt = "end"; await assert.rejects(resolveAndProject([row()], snapshot(), { allowInsert: true, adapter: {} }), value => value === h.marker); assert.equal(names().includes("writeIds"), false);
});
