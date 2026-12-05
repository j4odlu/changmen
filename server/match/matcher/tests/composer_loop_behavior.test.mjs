import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("loop fixture"), prune: vi.fn(), archive: vi.fn(), compose: vi.fn() }));
const call = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; };
vi.mock("@changmen/db", () => ({ pruneMatchesOlderThanCollectPast: (...a) => { call("prune", ...a); return h.prune(...a); }, archiveStaleClientMatchRows: (...a) => { call("archive", ...a); return h.archive(...a); }, formatArchiveCounts: counts => { call("format", counts); return "counts"; } }));
vi.mock("../lib/config.ts", () => ({ COMPOSER_INTERVAL_MS: 1000, COMPOSER_ARCHIVE_INTERVAL_MS: 10000, isComposerWriteEnabled: () => { call("writeEnabled"); return h.state.write; }, isComposerForceReanchor: () => false }));
vi.mock("../lib/env_composer.ts", () => ({}));
vi.mock("../lib/heartbeat.ts", () => ({ writeComposerHeartbeat: (...a) => call("heartbeat", ...a), COMPOSER_HEARTBEAT_PATH: "unused", readMatcherHeartbeat: () => null, sanitizeMatcherHeartbeat: () => null, isMatcherRunning: () => false, sanitizeComposerHeartbeat: () => null }));
vi.mock("../lib/write_guard.ts", async original => ({ ...await original(), assertComposerMayWrite: () => { call("guard"); return h.state.guard; } }));
vi.mock("../compose/compose_once.ts", () => ({ composeOnce: (...a) => { call("compose", ...a); return h.compose(...a); } }));
beforeEach(() => {
  vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(1800000000000); vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "error").mockImplementation(() => {});
  h.trace = []; h.state = { write: false, guard: { ok: true } }; h.prune.mockReset().mockResolvedValue({ platform: { deleted: 0 }, client: { ended: 0 } }); h.archive.mockReset().mockResolvedValue({ rds: { client_matches: 0 }, scope: "client" }); h.compose.mockReset().mockResolvedValue({ matchCount: 7, builtAt: 1700, wrote: false, projectStats: { locked: 1, unlocked: 2, omitEvents: 3, reanchored: 0 }, alignStats: { alignedById: 4, alignedByName: 5 }, endedCount: 0 });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); });
const load = () => import("../compose/loop.ts");
const names = () => h.trace.map(call => call[0]);
it("dry-run skips archive and preserves the composer result and heartbeat fields", async () => {
  const loop = await load(), expected = await h.compose(); h.compose.mockClear(); const result = await loop.runComposerOnce(); assert.equal(result, expected); assert.deepEqual(names(), ["writeEnabled", "writeEnabled", "compose", "heartbeat"]); assert.deepEqual(h.trace.at(-1)[1], { matchCount: 7, intervalMs: 1000, builtAt: 1700, wrote: false });
});
it("checks the writer guard before pruning or archiving", async () => {
  const loop = await load(); h.state.write = true; h.state.guard = { ok: false, reason: "peer" }; await assert.rejects(loop.runComposerOnce(), /peer/); assert.deepEqual(names(), ["writeEnabled", "guard"]);
});
it("prunes and archives under the shared lock before composing in write mode", async () => {
  const loop = await load(); h.state.write = true; await loop.runComposerOnce(); assert.deepEqual(names(), ["writeEnabled", "guard", "writeEnabled", "prune", "archive", "format", "compose", "heartbeat"]); assert.deepEqual(h.compose.mock.calls[0][0], { write: true });
});
it("waits behind an existing lifecycle writer before pruning", async () => {
  const loop = await load(), guard = await import("../lib/write_guard.ts"); h.state.write = true; let release, entered; const started = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; }); const writer = guard.withMatcherWriteLock(async () => { entered(); await gate; }); await started; const pending = loop.runComposerOnce(); await Promise.resolve(); assert.equal(h.prune.mock.calls.length, 0); release(); await writer; await pending; assert.equal(h.prune.mock.calls.length, 1);
});
it("continues to archive and compose after a prune failure", async () => {
  const loop = await load(); h.state.write = true; h.prune.mockRejectedValueOnce(h.marker); await loop.runComposerOnce(); assert.equal(h.archive.mock.calls.length, 1); assert.equal(h.compose.mock.calls.length, 1); assert.match(console.warn.mock.calls[0][0], /past prune failed/);
});
it("propagates archive failure before compose and retries without a cooldown", async () => {
  const loop = await load(); h.state.write = true; h.archive.mockRejectedValueOnce(h.marker); await assert.rejects(loop.runComposerOnce(), value => value === h.marker); assert.equal(h.compose.mock.calls.length, 0); await loop.runComposerOnce(); assert.equal(h.archive.mock.calls.length, 2); assert.equal(h.compose.mock.calls.length, 1);
});
it("starts the archive cooldown after successful archive completion", async () => {
  const loop = await load(); h.state.write = true; let release; h.archive.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const first = loop.runComposerOnce(); for (let i = 0; i < 8; i++) await Promise.resolve(); assert.equal(typeof release, "function"); vi.setSystemTime(1800000005000); release({ rds: null }); await first; vi.setSystemTime(1800000014999); await loop.runComposerOnce(); assert.equal(h.archive.mock.calls.length, 1); vi.setSystemTime(1800000015000); await loop.runComposerOnce(); assert.equal(h.archive.mock.calls.length, 2);
});
it("shares one in-flight archive across independently requested runs", async () => {
  const loop = await load(); h.state.write = true; let release; h.prune.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const a = loop.runComposerOnce(), b = loop.runComposerOnce(); for (let i = 0; i < 8; i++) await Promise.resolve(); assert.equal(h.prune.mock.calls.length, 1); release({}); await Promise.all([a, b]); assert.equal(h.archive.mock.calls.length, 1); assert.equal(h.compose.mock.calls.length, 2);
});
it("does not heartbeat a failed compose call", async () => {
  const loop = await load(); h.compose.mockRejectedValueOnce(h.marker); await assert.rejects(loop.runComposerOnce(), value => value === h.marker); assert(!names().includes("heartbeat"));
});
it("propagates heartbeat failure after a completed compose call", async () => {
  const loop = await load(); h.state.failAt = "heartbeat"; await assert.rejects(loop.runComposerOnce(), value => value === h.marker); assert.equal(h.compose.mock.calls.length, 1);
});
it("finishes the initial tick before installing the interval", async () => {
  const loop = await load(); let release; h.compose.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = loop.startComposerLoop(); for (let i = 0; i < 8; i++) await Promise.resolve(); assert.equal(vi.getTimerCount(), 0); release({ matchCount: 0, projectStats: {} }); const result = await pending; assert.equal(result.ok, true); assert.equal(result.intervalMs, 1000); assert.equal(vi.getTimerCount(), 1);
});
it("keeps duplicate starts from installing a second interval", async () => {
  const loop = await load(); await loop.startComposerLoop(); assert.deepEqual(await loop.startComposerLoop(), { ok: false, alreadyRunning: true }); assert.equal(vi.getTimerCount(), 1); assert.equal(h.compose.mock.calls.length, 1);
});
it("catches a failed initial tick and still schedules subsequent ticks", async () => {
  const loop = await load(); h.compose.mockRejectedValueOnce(h.marker); assert.equal((await loop.startComposerLoop()).ok, true); assert.equal(console.error.mock.calls.length, 1); await vi.advanceTimersByTimeAsync(1000); assert.equal(h.compose.mock.calls.length, 2);
});
it("skips interval ticks while an earlier tick remains in flight", async () => {
  const loop = await load(); await loop.startComposerLoop(); let release; h.compose.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); await vi.advanceTimersByTimeAsync(1000); assert.equal(h.compose.mock.calls.length, 2); await vi.advanceTimersByTimeAsync(3000); assert.equal(h.compose.mock.calls.length, 2); assert.equal(console.warn.mock.calls.length, 3); release({ matchCount: 0, projectStats: {} }); for (let i = 0; i < 10; i++) await Promise.resolve(); await vi.advanceTimersByTimeAsync(1000); assert.equal(h.compose.mock.calls.length, 3);
});
it("retains running state when startup logging throws", async () => {
  const loop = await load(); console.log.mockImplementationOnce(() => { throw h.marker; }); await assert.rejects(loop.startComposerLoop(), value => value === h.marker); assert.deepEqual(await loop.startComposerLoop(), { ok: false, alreadyRunning: true }); assert.equal(vi.getTimerCount(), 0);
});
it("retains repeated write-enabled reads rather than caching the archive decision", async () => {
  const loop = await load(); let reads = 0; Object.defineProperty(h.state, "write", { get() { return ++reads === 1; } }); await loop.runComposerOnce(); assert.equal(h.archive.mock.calls.length, 0); assert.deepEqual(h.compose.mock.calls[0][0], { write: true });
});
