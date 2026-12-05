import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("embedded matcher fixture"), prune: vi.fn(), archive: vi.fn(), merge: vi.fn(), ensure: vi.fn() }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; };
vi.mock("@changmen/db", () => ({ pruneMatchesOlderThanCollectPast: (...a) => { call("prune", ...a); return h.prune(...a); }, archiveStaleClientMatchRows: (...a) => { call("archive", ...a); return h.archive(...a); }, formatArchiveCounts: counts => { call("format", counts); return "counts"; } }));
vi.mock("../lib/config.ts", () => ({ MATCHER_INTERVAL_MS: 1000, MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 10000 }));
vi.mock("../lib/env.ts", () => ({}));
vi.mock("../lib/heartbeat.ts", () => ({ writeMatcherHeartbeat: (...a) => call("heartbeat", ...a) }));
vi.mock("../ops/match_merge_once.ts", () => ({ ensureTeamPlugin: (...a) => { call("ensure", ...a); return h.ensure(...a); }, matchMergeOnce: (...a) => { call("merge", ...a); return h.merge(...a); } }));
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  for (const name of ["log", "warn", "error"]) vi.spyOn(console, name).mockImplementation(() => {});
  h.trace = []; h.state = {}; h.ensure.mockReset().mockResolvedValue(undefined); h.prune.mockReset().mockResolvedValue({ platform: { deleted: 0 }, client: { ended: 0 } }); h.archive.mockReset().mockResolvedValue({ rds: null, scope: "client" }); h.merge.mockReset().mockResolvedValue({ matchCount: 7, builtAt: 1700, teamReg: null, hotCollector: null, matchIdBackfill: null });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });
const load = () => import("../loop.ts");
const names = () => h.trace.map(call => call[0]);
const drain = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
it("preserves result identity and archives before merge and heartbeat", async () => {
  const loop = await load(), expected = await h.merge(); h.merge.mockClear(); assert.equal(await loop.runMatcherOnce(), expected); assert.deepEqual(names(), ["prune", "archive", "merge", "heartbeat"]); assert.deepEqual(h.trace.at(-1)[1], { matchCount: 7, builtAt: 1700, intervalMs: 1000 });
});
it("continues after prune failure but retries archive failure without merging", async () => {
  const loop = await load(); h.prune.mockRejectedValueOnce(h.marker); h.archive.mockRejectedValueOnce(h.marker); await assert.rejects(loop.runMatcherOnce(), e => e === h.marker); assert.equal(console.warn.mock.calls.length, 1); assert.equal(h.merge.mock.calls.length, 0); await loop.runMatcherOnce(); assert.equal(h.archive.mock.calls.length, 2);
});
it("starts cooldown at archive completion and retries at the equality boundary", async () => {
  const loop = await load(); let release; h.archive.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = loop.runMatcherOnce(); await drain(); vi.setSystemTime(1800000005000); release({ rds: null }); await pending; vi.setSystemTime(1800000014999); await loop.runMatcherOnce(); assert.equal(h.archive.mock.calls.length, 1); vi.setSystemTime(1800000015000); await loop.runMatcherOnce(); assert.equal(h.archive.mock.calls.length, 2);
});
it("shares an in-flight archive while retaining independent merge calls", async () => {
  const loop = await load(); let release; h.prune.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const a = loop.runMatcherOnce(), b = loop.runMatcherOnce(); await drain(); assert.equal(h.prune.mock.calls.length, 1); release({}); await Promise.all([a, b]); assert.equal(h.archive.mock.calls.length, 1); assert.equal(h.merge.mock.calls.length, 2);
});
it("keeps cooldown after a post-archive formatter failure", async () => {
  const loop = await load(); h.archive.mockResolvedValue({ rds: {}, scope: "client" }); h.state.failAt = "format"; await assert.rejects(loop.runMatcherOnce(), e => e === h.marker); h.state.failAt = null; await loop.runMatcherOnce(); assert.equal(h.archive.mock.calls.length, 1); assert.equal(h.merge.mock.calls.length, 1);
});
it("does not heartbeat a failed merge", async () => {
  const loop = await load(); h.merge.mockRejectedValueOnce(h.marker); await assert.rejects(loop.runMatcherOnce(), e => e === h.marker); assert(!names().includes("heartbeat"));
});
it("preserves completed merge effects when heartbeat fails", async () => {
  const loop = await load(); h.state.failAt = "heartbeat"; await assert.rejects(loop.runMatcherOnce(), e => e === h.marker); assert.equal(h.merge.mock.calls.length, 1);
});
it("preserves team registration, hot collector and backfill summary branches", async () => {
  const loop = await load(); h.merge.mockResolvedValue({ matchCount: 2, teamReg: { registered: 3, scanned: 8 }, hotCollector: { OB: true, PB: false, PM: 1 }, matchIdBackfill: { updated: 4 } }); await loop.runMatcherOnce(); assert.match(console.log.mock.calls.at(-1)[0], /自动收录队伍 3 条 · hot=OB,PM · backfill match_id 4/);
});
it("keeps repeated team result getter reads", async () => {
  const loop = await load(); let reads = 0; h.merge.mockResolvedValue({ matchCount: 2, get teamReg() { reads++; return { registered: 0, scanned: 3 }; } }); await loop.runMatcherOnce(); assert.equal(reads, 3); assert.match(console.log.mock.calls.at(-1)[0], /队伍扫描 3/);
});
it("completes the first tick before installing the interval", async () => {
  const loop = await load(); let release; h.merge.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = loop.startMatcherLoop(); await drain(); assert.equal(loop.getMatcherLoopState().running, true); assert.equal(vi.getTimerCount(), 0); release({ matchCount: 0 }); assert.deepEqual(await pending, { ok: true, pid: process.pid, intervalMs: 1000 }); assert.equal(vi.getTimerCount(), 1); assert.equal(names()[0], "ensure");
});
it("rejects duplicate starts while plugin initialization is pending", async () => {
  const loop = await load(); let release; h.ensure.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = loop.startMatcherLoop(); assert.deepEqual(await loop.startMatcherLoop(), { ok: false, alreadyRunning: true, pid: process.pid }); release(); await pending; assert.equal(h.ensure.mock.calls.length, 1); assert.equal(vi.getTimerCount(), 1);
});
it("retains running state on plugin initialization failure until stopped", async () => {
  const loop = await load(); h.ensure.mockRejectedValueOnce(h.marker); await assert.rejects(loop.startMatcherLoop(), e => e === h.marker); assert.equal(loop.getMatcherLoopState().running, true); assert.deepEqual(loop.stopMatcherLoop(), { ok: true, stopped: true, pid: process.pid }); assert.equal((await loop.startMatcherLoop()).ok, true);
});
it("retains running state on initial heartbeat failure", async () => {
  const loop = await load(); h.state.failAt = "heartbeat"; await assert.rejects(loop.startMatcherLoop(), e => e === h.marker); assert.equal(loop.getMatcherLoopState().running, true); assert.equal(vi.getTimerCount(), 0);
});
it("logs a nonfatal initial failure and schedules later ticks", async () => {
  const loop = await load(); h.merge.mockRejectedValueOnce(h.marker); assert.equal((await loop.startMatcherLoop()).ok, true); assert.equal(console.error.mock.calls.length, 1); await vi.advanceTimersByTimeAsync(1000); assert.equal(h.merge.mock.calls.length, 2);
});
it("resets running state on a fatal first tick without installing a timer", async () => {
  const loop = await load(); h.merge.mockRejectedValueOnce(h.marker); await assert.rejects(loop.startMatcherLoop({ exitOnFatal: true }), e => e === h.marker); assert.equal(loop.getMatcherLoopState().running, false); assert.equal(vi.getTimerCount(), 0);
});
it("preserves the secondary TypeError for a null throw in tick error logging", async () => {
  const loop = await load(); h.merge.mockRejectedValueOnce(null); await assert.rejects(loop.startMatcherLoop(), TypeError); assert.equal(loop.getMatcherLoopState().running, false);
});
it("allows overlapping timer callbacks to reach the existing merge service", async () => {
  const loop = await load(); await loop.startMatcherLoop(); let release; h.merge.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); await vi.advanceTimersByTimeAsync(1000); await vi.advanceTimersByTimeAsync(2000); assert.equal(h.merge.mock.calls.length, 4); release({ matchCount: 0 }); await drain();
});
it("rechecks the mutable fatal option on scheduled errors and requests exit", async () => {
  const loop = await load(), options = { exitOnFatal: false }; await loop.startMatcherLoop(options); const exit = vi.spyOn(process, "exit").mockImplementation(() => {}); options.exitOnFatal = true; h.merge.mockRejectedValueOnce(h.marker); await vi.advanceTimersByTimeAsync(1000); assert.equal(console.error.mock.calls.length, 2); assert.deepEqual(exit.mock.calls, [[1]]); assert.equal(loop.getMatcherLoopState().running, true);
});
it("stops idempotently and retains archive cooldown across restart", async () => {
  const loop = await load(); assert.equal(loop.stopMatcherLoop().stopped, false); await loop.startMatcherLoop(); assert.equal(loop.stopMatcherLoop().stopped, true); assert.deepEqual(loop.getMatcherLoopState(), { running: false, pid: null, intervalMs: 1000 }); assert.equal(loop.stopMatcherLoop().stopped, false); await loop.startMatcherLoop(); assert.equal(h.archive.mock.calls.length, 1); assert.equal(vi.getTimerCount(), 1);
});
it("stop does not cancel an already running scheduled merge", async () => {
  const loop = await load(); await loop.startMatcherLoop(); let release; h.merge.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); await vi.advanceTimersByTimeAsync(1000); const heartbeats = names().filter(n => n === "heartbeat").length; loop.stopMatcherLoop(); release({ matchCount: 9 }); await drain(); assert.equal(names().filter(n => n === "heartbeat").length, heartbeats + 1); assert.equal(vi.getTimerCount(), 0); assert.equal(loop.getMatcherLoopState().running, false);
});
it("preserves stop-during-start behavior, including late interval installation", async () => {
  const loop = await load(); let release; h.ensure.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = loop.startMatcherLoop(); loop.stopMatcherLoop(); release(); assert.equal((await pending).ok, true); assert.equal(loop.getMatcherLoopState().running, false); assert.equal(vi.getTimerCount(), 1); loop.stopMatcherLoop(); assert.equal(vi.getTimerCount(), 0);
});
it("retains running state if interval registration throws after the first tick", async () => {
  const loop = await load(); vi.spyOn(globalThis, "setInterval").mockImplementationOnce(() => { throw h.marker; }); await assert.rejects(loop.startMatcherLoop(), e => e === h.marker); assert.equal(loop.getMatcherLoopState().running, true); assert.equal(h.merge.mock.calls.length, 1);
});
