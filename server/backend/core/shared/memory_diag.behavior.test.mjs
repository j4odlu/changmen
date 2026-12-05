import v8 from "node:v8";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ collector: vi.fn(), cache: vi.fn(), rds: vi.fn(), outbound: vi.fn(), ws: vi.fn(), timing: vi.fn(), embedded: vi.fn(), loop: vi.fn(), matcherCache: vi.fn(), store: {} }));
vi.mock("@changmen/db", () => ({ getRdsWriteQueueStats: h.rds }));
vi.mock("@changmen/api-contract/schemas", () => ({ getGetMatchsOutboundWarnStats: h.outbound }));
vi.mock("@changmen/ws-forward", () => ({ getWsForwardStatus: h.ws }));
vi.mock("../db/store.js", () => ({ getMemoryCacheStats: h.cache }));
vi.mock("../esport-api/store.js", () => ({ default: h.store }));
vi.mock("./matcher_mode.ts", () => ({ isEmbeddedMatcher: h.embedded }));
vi.mock("./esport_request_timing.js", () => ({ getEsportRequestTimingSnapshot: h.timing }));
const load = () => import("./memory_diag.js");
const snapshot = async () => (await load()).buildMemoryDiagSnapshot();
const MiB = 1048576;

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  for (const mock of [h.collector, h.cache, h.rds, h.outbound, h.ws, h.timing, h.embedded, h.loop, h.matcherCache]) mock.mockReset();
  h.store.getCollectorMemoryStats = h.collector;
  h.collector.mockReturnValue({ approxJsonBytes: { matches: MiB, bets: 2 * MiB, timers: MiB / 2 } });
  h.cache.mockReturnValue({ approxJsonBytes: { clientMatches: MiB / 2 } });
  h.rds.mockReturnValue({ pending: 2 }); h.outbound.mockReturnValue({ checks: 3 });
  h.ws.mockReturnValue({ enabled: true, platforms: ["synthetic"], platformStats: { a: { active: 2, totalConnections: 7 }, b: { active: 3, totalConnections: 9 } } });
  h.timing.mockReturnValue({ counter: 2, lastAction: "last", lastDelayMs: 17, byAction: [{ action: "low", count: 1, maxMs: 4, avgMs: 3 }, { action: "high", count: 3, maxMs: 9, avgMs: 7 }] });
  h.embedded.mockReturnValue(true); h.loop.mockReturnValue({ running: true }); h.matcherCache.mockReturnValue([{ hits: 4 }]);
  vi.doMock("@changmen/matcher/loop.js", () => ({ getMatcherLoopState: h.loop }));
  vi.doMock("@changmen/matcher/ops/rds_snapshot_cache.js", () => ({ getMatcherRdsSnapshotCacheStats: h.matcherCache }));
  vi.spyOn(process, "memoryUsage").mockReturnValue({ rss: 10 * MiB, heapUsed: 4 * MiB, heapTotal: 6 * MiB, external: MiB, arrayBuffers: MiB / 2 });
  vi.spyOn(process, "uptime").mockReturnValue(123.9); vi.spyOn(Date, "now").mockReturnValue(1700000000123);
  vi.spyOn(v8, "getHeapStatistics").mockReturnValue({ heap_size_limit: 32 * MiB, malloced_memory: MiB, peak_malloced_memory: 2 * MiB, number_of_native_contexts: 3, number_of_detached_contexts: 1 });
  vi.spyOn(v8, "writeHeapSnapshot").mockReturnValue("synthetic-port-result");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("memory diagnostics compatibility", () => {
  it("keeps the process snapshot fields and original MiB rounding", async () => {
    expect((await load()).getProcessMemorySnapshot()).toEqual({ rssMb: 10, heapUsedMb: 4, heapTotalMb: 6, externalMb: 1, arrayBuffersMb: 1, nonHeapMb: 6, heapLimitMb: 32, mallocedMb: 1, peakMallocedMb: 2, nativeContextCount: 3, detachedContextCount: 1 });
  });
  it("defaults missing array-buffer bytes to zero", async () => { process.memoryUsage.mockReturnValue({ rss: 0, heapUsed: 0, heapTotal: 0, external: 0 }); expect((await load()).getProcessMemorySnapshot().arrayBuffersMb).toBe(0); });
  it("clamps only the non-heap estimate when heap usage exceeds RSS", async () => { process.memoryUsage.mockReturnValue({ rss: MiB, heapUsed: 2 * MiB, heapTotal: -MiB, external: -MiB }); const r = (await load()).getProcessMemorySnapshot(); expect(r.nonHeapMb).toBe(0); expect(r.heapTotalMb).toBe(-1); expect(r.externalMb).toBe(-1); });
  it("retains Number conversion and NaN propagation in byte rounding", async () => { process.memoryUsage.mockReturnValue({ rss: "1048576", heapUsed: 0, heapTotal: "invalid", external: null, arrayBuffers: undefined }); const r = (await load()).getProcessMemorySnapshot(); expect(r.rssMb).toBe(1); expect(r.heapTotalMb).toBeNaN(); expect(r.externalMb).toBe(0); });
  it("reads clock, uptime, PID and embedded state at snapshot time", async () => { const r = await snapshot(); expect([r.at, r.uptimeSec, r.pid, r.embeddedMatcher]).toEqual([1700000000123, 123, process.pid, true]); });
  it("preserves raw collector, database, queue and outbound references", async () => { const r = await snapshot(); expect(r.collector).toBe(h.collector.mock.results[0].value); expect(r.dbCache).toBe(h.cache.mock.results[0].value); expect(r.rdsWrite).toBe(h.rds.mock.results[0].value); expect(r.getMatchsOutbound).toBe(h.outbound.mock.results[0].value); });
  it("sums the same four approximate JSON byte fields", async () => { expect((await snapshot()).approxHeapDataMb).toBe(4); });
  it("retains raw string concatenation before dividing approximate bytes", async () => { h.collector.mockReturnValue({ approxJsonBytes: { matches: "1048576", bets: 0, timers: 0 } }); h.cache.mockReturnValue({ approxJsonBytes: { clientMatches: 0 } }); expect((await snapshot()).approxHeapDataMb).toBe(1000); });
  it("returns null when the collector method is missing or returns undefined", async () => { delete h.store.getCollectorMemoryStats; expect((await snapshot()).collector).toBeNull(); h.store.getCollectorMemoryStats = () => undefined; expect((await snapshot()).collector).toBeNull(); });
  it("defaults absent approximate-byte fields without replacing raw cache values", async () => { h.collector.mockReturnValue(null); h.cache.mockReturnValue(null); const r = await snapshot(); expect(r.collector).toBeNull(); expect(r.dbCache).toBeNull(); expect(r.approxHeapDataMb).toBe(0); });
  it("preserves WebSocket fields and raw object references", async () => { const r = await snapshot(), ws = h.ws.mock.results[0].value; expect(r.wsForward).toEqual({ enabled: true, platforms: ws.platforms, platformStats: ws.platformStats, activeTotal: 5, totalConnectionsEver: 16 }); expect(r.wsForward.platforms).toBe(ws.platforms); expect(r.wsForward.platformStats).toBe(ws.platformStats); });
  it("uses zero totals for absent platform stats", async () => { h.ws.mockReturnValue({ enabled: false, platforms: [] }); const r = await snapshot(); expect(r.wsForward.activeTotal).toBe(0); expect(r.wsForward.totalConnectionsEver).toBe(0); expect(r.wsForward.platformStats).toBeUndefined(); });
  it("preserves falsy fallbacks and string addition in WebSocket totals", async () => { h.ws.mockReturnValue({ platformStats: { a: { active: "2", totalConnections: null }, b: { active: 3, totalConnections: NaN } } }); const r = await snapshot(); expect(r.wsForward.activeTotal).toBe("023"); expect(r.wsForward.totalConnectionsEver).toBe(0); });
  it("returns matcher observation objects by reference", async () => { const r = await snapshot(); expect(r.matcherLoop).toBe(h.loop.mock.results[0].value); expect(r.matcherRdsCache).toBe(h.matcherCache.mock.results[0].value); });
  it("isolates a matcher loop getter failure from cache observation", async () => { h.loop.mockImplementation(() => { throw Error("loop"); }); const r = await snapshot(); expect(r.matcherLoop).toBeNull(); expect(r.matcherRdsCache).toEqual([{ hits: 4 }]); });
  it("isolates a matcher cache getter failure from loop observation", async () => { h.matcherCache.mockImplementation(() => { throw Error("cache"); }); const r = await snapshot(); expect(r.matcherLoop).toEqual({ running: true }); expect(r.matcherRdsCache).toBeNull(); });
  it("isolates a rejected matcher loop import", async () => { vi.doMock("@changmen/matcher/loop.js", () => { throw Error("loop module unavailable"); }); const r = await snapshot(); expect(r.matcherLoop).toBeNull(); expect(r.matcherRdsCache).toEqual([{ hits: 4 }]); });
  it("isolates a rejected matcher cache import", async () => { vi.doMock("@changmen/matcher/ops/rds_snapshot_cache.js", () => { throw Error("cache module unavailable"); }); const r = await snapshot(); expect(r.matcherLoop).toEqual({ running: true }); expect(r.matcherRdsCache).toBeNull(); });
  it("ranks at most ten actions by descending count without mutating the timing input", async () => { const byAction = Array.from({ length: 14 }, (_, i) => ({ action: "a" + i, count: i, maxMs: i + 1, avgMs: i / 2, lastAt: 99 })), original = [...byAction]; h.timing.mockReturnValue({ counter: 40, lastAction: "last", lastDelayMs: 17, byAction }); const r = await snapshot(); expect(r.esportApi.topByCount.map(x => x.action)).toEqual(Array.from({ length: 10 }, (_, i) => "a" + (13 - i))); expect(Object.keys(r.esportApi.topByCount[0])).toEqual(["action", "count", "maxMs", "avgMs"]); expect(byAction).toEqual(original); expect(r.esportApi.topByCount[0]).not.toBe(byAction[13]); });
  it("retains stable tie order and raw projected timing values", async () => { const first = { action: "one", count: "3", maxMs: null, avgMs: "4" }, second = { action: "two", count: 3 }; h.timing.mockReturnValue({ byAction: [first, second] }); expect((await snapshot()).esportApi.topByCount).toEqual([{ ...first }, { ...second, maxMs: undefined, avgMs: undefined }]); });
  it("propagates mandatory telemetry failures with the same error identity", async () => { const failure = Error("mandatory"); h.cache.mockImplementation(() => { throw failure; }); await expect(snapshot()).rejects.toBe(failure); expect(h.rds).not.toHaveBeenCalled(); expect(h.loop).not.toHaveBeenCalled(); });
  it("keeps aggregation errors outside the matcher catch scopes", async () => { h.ws.mockReturnValue({ platformStats: { broken: null } }); await expect(snapshot()).rejects.toBeInstanceOf(TypeError); expect(h.loop).toHaveBeenCalledTimes(1); expect(h.matcherCache).toHaveBeenCalledTimes(1); });
  it("preserves telemetry read order and collector method receiver", async () => { const order = []; for (const [name, fn] of [["collector", h.collector], ["cache", h.cache], ["rds", h.rds], ["outbound", h.outbound], ["ws", h.ws], ["timing", h.timing], ["loop", h.loop], ["matcherCache", h.matcherCache], ["embedded", h.embedded]]) { const impl = fn.getMockImplementation(); fn.mockImplementation(function (...args) { order.push(name); if (name === "collector") expect(this).toBe(h.store); expect(args).toEqual([]); return impl.apply(this, args); }); } await snapshot(); expect(order).toEqual(["collector", "cache", "rds", "outbound", "ws", "timing", "loop", "matcherCache", "embedded"]); });
  it("passes the exact explicit heap path to the writer and ignores its returned path", async () => { expect((await load()).writeHeapSnapshotFile("C:/synthetic/" )).toBe(`C:/synthetic//heap-${process.pid}-1700000000123.heapsnapshot`); expect(v8.writeHeapSnapshot.mock.calls).toEqual([[`C:/synthetic//heap-${process.pid}-1700000000123.heapsnapshot`]]); });
  it("reads the heap directory environment at each call with the original empty fallback", async () => { const api = await load(); vi.stubEnv("ESPORT_DATA_DIR", "/synthetic"); expect(api.writeHeapSnapshotFile()).toMatch(/^\/synthetic\/heap-/); vi.stubEnv("ESPORT_DATA_DIR", ""); expect(api.writeHeapSnapshotFile()).toMatch(/^\/tmp\/heap-/); expect(api.writeHeapSnapshotFile("")).toMatch(/^\/heap-/); });
  it("propagates heap writer failure without changing its identity", async () => { const failure = Error("synthetic writer"); v8.writeHeapSnapshot.mockImplementation(() => { throw failure; }); expect(() => (v8.writeHeapSnapshot("probe"))).toThrow(failure); const api = await load(); expect(() => api.writeHeapSnapshotFile("/synthetic")).toThrow(failure); });
});
