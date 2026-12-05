import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("compose fixture") }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; };
vi.mock("@changmen/db", () => ({ isMatcherStoreReady: () => { call("ready"); return h.state.ready; }, getClientMatchIdAdapter: () => { call("adapter"); return h.state.adapter; } }));
vi.mock("../lib/config.ts", () => ({ isComposerWriteEnabled: () => { call("defaultWrite"); return h.state.defaultWrite; }, isComposerForceReanchor: () => false, isComposerStickyOrientation: () => false }));
vi.mock("../lib/env_composer.ts", () => ({}));
vi.mock("../lib/heartbeat.ts", () => ({ writeComposerHeartbeat: (...args) => call("heartbeat", ...args), COMPOSER_HEARTBEAT_PATH: "unused", readMatcherHeartbeat: () => null, sanitizeMatcherHeartbeat: () => null, isMatcherRunning: () => false, sanitizeComposerHeartbeat: () => null }));
vi.mock("../lib/write_guard.ts", async original => ({ ...await original(), assertComposerMayWrite: (...args) => { call("guard", ...args); return h.state.guard; } }));
vi.mock("../compose/io/snapshot.ts", () => ({ loadSnapshot: async (...args) => { call("load", ...args); if (h.state.loadGate) await h.state.loadGate; return h.state.snapshot; } }));
vi.mock("../compose/io/venues_only.ts", () => ({ snapshotFromVenuesOnly: source => { call("isolate", source); return { ...source, clientRows: [], alignClientRows: [], platformBindingsByClientId: null, platformOverrides: {}, _fromVenuesOnly: true }; } }));
vi.mock("../compose/io/write.ts", () => ({ writeClientMatches: async (...args) => { call("write", ...args); if (h.state.writeGate) await h.state.writeGate; } }));
vi.mock("../compose/refresh_matches.ts", () => ({ refreshExistingMatches: (...args) => { call("refresh", ...args); return h.state.refreshed; } }));
vi.mock("../compose/pipeline.ts", () => ({ composeFromSnapshot: (...args) => { call("cluster", ...args); return { list: h.state.list, alignStats: { alignedById: 0 }, skippedBindings: 2 }; }, runMatchPass: (...args) => { call("match", ...args); return { info: h.state.matched, projectStats: { locked: 1 }, mergedDuplicateIds: 3, existingIdKeyIndex: h.state.index }; }, runEndPass: (...args) => { call("end", ...args); return { info: h.state.active, endedRows: h.state.ended, endedCount: h.state.ended.length }; }, resolveMatchIdsForWrite: async (...args) => { call("ids", ...args); return h.state.assigned; } }));
vi.mock("../compose/shape/ended_filter.ts", () => ({ ALL_SOURCES_GONE_MS: 180000, isClientMatchPmEnded: row => !!row.terminal, allPlatformSourcesGone: () => h.state.gone }));
vi.mock("../ops/backfill_platform_match_ids.ts", () => ({ backfillPlatformMatchIdsForIdMerges: async (...args) => { call("backfill", ...args); return h.state.backfill; } }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: (...args) => call("invalidate", ...args) }));
import { composeOnce, resolveComposeEndPatch, shouldAllowEmptyWrite } from "../compose/compose_once.ts";
beforeEach(() => {
  vi.restoreAllMocks(); vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
  h.trace = []; const row = { ID: 7, Matchs: { OB: "o" }, Bets: [] }; h.state = { ready: true, adapter: {}, guard: { ok: true }, snapshot: { matches: {}, clientRows: [], alignClientRows: [], bets: {}, timers: {}, teamReg: { registered: 0 }, nameSync: { updated: 0 } }, list: [row], matched: [row], refreshed: [row], active: [row], assigned: [{ ...row, ID: 101 }], ended: [], index: new Map(), backfill: { updated: 1, skipped: 0, conflicts: 0 } };
});
const names = () => h.trace.map(call => call[0]);
it("dry-run follows load, cluster, Match, refresh and End without writer effects", async () => {
  const out = await composeOnce({ write: false, registerTeams: false }); assert.deepEqual(names(), ["load", "cluster", "match", "refresh", "end"]); assert.equal(out.info, h.state.active); assert.equal(out.matches, h.state.snapshot.matches); assert.equal(out.wrote, false); assert.equal(out.matchIdBackfill, null);
});
it("write follows ID resolution, guard, committed write, heartbeat and backfill in order", async () => {
  const out = await composeOnce({ write: true }); assert.deepEqual(names(), ["load", "cluster", "match", "refresh", "end", "ready", "adapter", "ids", "guard", "write", "heartbeat", "backfill", "invalidate"]); assert.equal(out.info, h.state.assigned); assert.equal(out.wrote, true); assert.equal(out.matchIdBackfill, h.state.backfill); assert.deepEqual(h.trace.at(-1)[1], ["platformMatches", "clientMatches"]);
});
it("refreshes before End and retains the original pass options and Match index", async () => {
  await composeOnce({ write: true, forceReanchorOrientation: true, stickyOrientation: false }); const refresh = h.trace.find(c => c[0] === "refresh"), end = h.trace.find(c => c[0] === "end"), ids = h.trace.find(c => c[0] === "ids"); assert.equal(refresh[1], h.state.matched); assert.equal(end[1], h.state.refreshed); assert.equal(end[3], refresh[3]); assert.equal(ids[3].existingIdKeyIndex, h.state.index); assert.equal(ids[3].forceReanchorOrientation, true);
});
it("rejects venue-only writes before loading a snapshot", async () => {
  await assert.rejects(composeOnce({ write: true, fromVenuesOnly: true }), /禁止写库/); assert.deepEqual(names(), []);
});
it("isolates venue-only dry-run input before clustering", async () => {
  const out = await composeOnce({ write: false, fromVenuesOnly: true }); assert.equal(names()[1], "isolate"); assert.equal(h.trace.find(c => c[0] === "cluster")[1]._fromVenuesOnly, true); assert.equal(out.fromVenuesOnly, true); assert.deepEqual(out.previousActiveIds, []);
});
it("keeps the guard after stub ID resolution and before committed writes", async () => {
  h.state.guard = { ok: false, reason: "other writer" }; await assert.rejects(composeOnce({ write: true }), /other writer/); assert.equal(names().at(-1), "guard"); assert(names().includes("ids")); assert(!names().includes("write"));
});
it("only exact true viaMatcherWriter skips the matcher heartbeat guard", async () => {
  await composeOnce({ write: true, viaMatcherWriter: true }); assert.deepEqual(h.trace.find(c => c[0] === "guard")[1], { skipMatcherHeartbeat: true }); h.trace = []; await composeOnce({ write: true, viaMatcherWriter: "true" }); assert.deepEqual(h.trace.find(c => c[0] === "guard")[1], { skipMatcherHeartbeat: false });
});
it("rejects empty writes when unrelated active rows were unprocessed", async () => {
  h.state.active = []; h.state.refreshed = []; h.state.snapshot.clientRows = [{ id: 9, start_time: Date.now() + 3600000, matchs: { OB: "o" } }]; await assert.rejects(composeOnce({ write: true }), /拒绝空写/); assert(!names().includes("write")); assert(!names().includes("ids"));
});
it("allows a targeted lifecycle end while retaining unrelated active gaps", async () => {
  h.state.active = []; h.state.refreshed = []; h.state.gone = false; h.state.snapshot.clientRows = [{ id: 8, terminal: true }, { id: 9 }]; const out = await composeOnce({ write: true }); assert.deepEqual(out.markEndedIds, [8]); assert.deepEqual(out.activeGaps, [9]); assert.equal(out.endedCount, 1); assert.equal(out.wrote, true);
});
it("forced empty writes retain the prior active rows for the writer", async () => {
  h.state.active = []; h.state.refreshed = []; h.state.snapshot.clientRows = [{ id: 9 }]; const out = await composeOnce({ write: true, allowEmptyWrite: true }); assert.equal(out.wrote, true); assert.equal(h.trace.find(c => c[0] === "write")[3].existingClientRows, h.state.snapshot.clientRows);
});
it("does not heartbeat or backfill when the committed write fails", async () => {
  h.state.failAt = "write"; await assert.rejects(composeOnce({ write: true }), value => value === h.marker); assert(!names().includes("heartbeat")); assert(!names().includes("backfill"));
});
it("propagates heartbeat failure after commit before backfill", async () => {
  h.state.failAt = "heartbeat"; await assert.rejects(composeOnce({ write: true }), value => value === h.marker); assert(names().includes("write")); assert(!names().includes("backfill"));
});
it("logs a backfill failure while retaining committed success", async () => {
  h.state.failAt = "backfill"; const out = await composeOnce({ write: true }); assert.equal(out.wrote, true); assert.equal(out.matchIdBackfill, null); assert(!names().includes("invalidate")); assert.equal(console.error.mock.calls.length, 1);
});
it("ignores cache invalidation failure after successful backfill", async () => {
  h.state.failAt = "invalidate"; const out = await composeOnce({ write: true }); assert.equal(out.wrote, true); assert.equal(out.matchIdBackfill.updated, 1); assert.equal(console.error.mock.calls.length, 0);
});
it("does not invalidate when backfill reports zero updates", async () => {
  h.state.backfill.updated = 0; await composeOnce({ write: true }); assert(!names().includes("invalidate"));
});
it("keeps distinct ended marker tests for previous active IDs and sticky ended IDs", async () => {
  h.state.snapshot.clientRows = [{ id: 8, ended_at: "" }, { id: 9, ended_at: false }, { id: 10, ended_at: 0 }, { id: 11, ended_at: null }]; const out = await composeOnce({ write: true }); assert.deepEqual(out.previousActiveIds, [11]); assert.deepEqual(h.trace.find(c => c[0] === "write")[3].stickyEndedIds, [8, 9, 10]);
});
it("serializes writing callers across the full snapshot-to-backfill cycle", async () => {
  let release; h.state.loadGate = new Promise(resolve => { release = resolve; }); const first = composeOnce({ write: true }), second = composeOnce({ write: true }); await vi.waitFor(() => assert.equal(names().filter(n => n === "load").length, 1)); release(); await Promise.all([first, second]); const firstBackfill = names().indexOf("backfill"), secondLoad = names().lastIndexOf("load"); assert(secondLoad > firstBackfill);
});
it("releases the write queue after a rejected caller", async () => {
  h.state.failAt = "load"; await assert.rejects(composeOnce({ write: true }), value => value === h.marker); h.state.failAt = null; assert.equal((await composeOnce({ write: true })).wrote, true);
});
it("keeps duplicate gap IDs and last stored row selection", () => {
  const out = resolveComposeEndPatch({ previousActiveIds: [7, 7], clientRows: [{ id: 7 }, { id: 7, terminal: true }] }); assert.deepEqual(out, { markEndedIds: [7, 7], activeGaps: [] });
});
it("does not coerce previous IDs or processed set entries in the empty-write coverage check", () => {
  assert.deepEqual(shouldAllowEmptyWrite({ info: [], previousActiveIds: ["7"], endedCount: 0 }), { ok: true, reason: "all_ended_no_previous" }); assert.equal(shouldAllowEmptyWrite({ info: [], previousActiveIds: [7], processedActiveIds: new Set(["7"]), endedCount: 1 }).ok, false);
});
