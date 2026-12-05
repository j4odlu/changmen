import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("matcher process fixture"), start: vi.fn(), stop: vi.fn() }));
const read = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) throw h.marker; return h.state[name]; };
vi.mock("../lib/heartbeat.ts", () => ({ readMatcherHeartbeat: () => read("read"), sanitizeMatcherHeartbeat: hb => read("sanitize", hb), isMatcherRunning: hb => read("alive", hb), clearMatcherHeartbeat: () => read("clear") }));
vi.mock("../runtime_ports.ts", () => ({ isEmbeddedMatcher: () => read("embedded") }));
vi.mock("../loop.ts", () => ({ getMatcherLoopState: () => read("loop"), startMatcherLoop: (...args) => { read("start", ...args); return h.start(...args); }, stopMatcherLoop: (...args) => { read("stop", ...args); return h.stop(...args); } }));
beforeEach(() => {
  h.trace = []; h.state = { loop: { running: false, pid: null, intervalMs: 1000 }, read: null, sanitize: null, alive: true, embedded: true }; h.start.mockReset().mockResolvedValue({ ok: true, pid: process.pid, intervalMs: 1000 }); h.stop.mockReset().mockReturnValue({ ok: true, stopped: true, pid: process.pid });
});
const load = () => import("../ui/matcher_process.ts");
const names = () => h.trace.map(row => row[0]);
it("returns the already-running local state before any heartbeat or host reads", async () => {
  const control = await load(); h.state.loop = { running: true, pid: 123 }; assert.deepEqual(await control.startMatcherProcess(), { ok: true, pid: 123, source: "embedded", warning: "匹配循环已在运行" }); assert.deepEqual(names(), ["loop"]);
});
it("reads, sanitizes and tests remote heartbeat in order before host startup", async () => {
  const control = await load(), raw = { pid: 21 }, sanitized = { pid: 42 }; h.state.read = raw; h.state.sanitize = sanitized; const result = await control.startMatcherProcess(); assert.equal(result.ok, false); assert.equal(result.pid, 42); assert.match(result.error, /PID 42/); assert.deepEqual(h.trace, [["loop"], ["read"], ["sanitize", raw], ["alive", sanitized]]);
});
it("does not test liveness when sanitizer discards the heartbeat", async () => {
  const control = await load(); h.state.read = { pid: 42 }; await control.startMatcherProcess(); assert.deepEqual(names(), ["loop", "read", "sanitize", "embedded", "start"]);
});
it("ignores a stale remote heartbeat and allows local startup", async () => {
  const control = await load(); h.state.sanitize = { pid: 42 }; h.state.alive = false; assert.equal((await control.startMatcherProcess()).ok, true); assert.deepEqual(names(), ["loop", "read", "sanitize", "alive", "embedded", "start"]);
});
it("coerces the heartbeat PID numerically before excluding this process", async () => {
  const control = await load(); h.state.sanitize = { pid: String(process.pid) }; assert.equal((await control.startMatcherProcess()).ok, true); assert.equal(h.start.mock.calls.length, 1);
});
it("still treats a live heartbeat without a PID as remote", async () => {
  const control = await load(); h.state.sanitize = {}; const result = await control.startMatcherProcess(); assert.equal(result.ok, false); assert(Object.hasOwn(result, "pid")); assert.equal(result.pid, undefined); assert.equal(h.start.mock.calls.length, 0);
});
it("blocks startup in a host that is not configured for embedded matching", async () => {
  const control = await load(); h.state.embedded = false; assert.deepEqual(await control.startMatcherProcess(), { ok: false, error: "合并循环由内嵌 web 进程管理，请使用 npm run web 启动" }); assert.equal(h.start.mock.calls.length, 0);
});
it("awaits startup and spreads its result with the embedded source overriding it", async () => {
  const control = await load(); let release; h.start.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = control.startMatcherProcess(); const meta = { keep: true }; release({ ok: true, source: "other", meta }); const result = await pending; assert.equal(result.source, "embedded"); assert.equal(result.meta, meta); assert.equal(h.start.mock.calls[0].length, 0);
});
it("preserves a duplicate-start result from the downstream scheduler", async () => {
  const control = await load(); h.start.mockResolvedValueOnce({ ok: false, alreadyRunning: true, pid: 123 }); assert.deepEqual(await control.startMatcherProcess(), { ok: false, alreadyRunning: true, pid: 123, source: "embedded" });
});
it("propagates startup rejection without clearing heartbeat or stopping", async () => {
  const control = await load(); h.start.mockRejectedValueOnce(h.marker); await assert.rejects(control.startMatcherProcess(), e => e === h.marker); assert(!names().includes("clear")); assert(!names().includes("stop"));
});
it("refuses to stop a remote process and leaves its heartbeat intact", async () => {
  const control = await load(); h.state.sanitize = { pid: 42 }; const result = await control.stopMatcherProcess(); assert.deepEqual(result, { ok: false, error: "合并循环在 web 进程运行（PID 42），请重启 web 进程停止", pid: 42 }); assert.deepEqual(names(), ["loop", "read", "sanitize", "alive"]);
});
it("returns not-running without clearing a same-process heartbeat", async () => {
  const control = await load(); h.state.sanitize = { pid: process.pid }; assert.deepEqual(await control.stopMatcherProcess(), { ok: false, error: "匹配循环未运行" }); assert(!names().includes("clear"));
});
it("stops a local loop before clearing heartbeat and adding source", async () => {
  const control = await load(); h.state.loop.running = true; const meta = {}; h.stop.mockReturnValueOnce({ ok: true, stopped: true, pid: 123, meta }); const result = await control.stopMatcherProcess(); assert.deepEqual(names(), ["loop", "stop", "clear"]); assert.equal(result.meta, meta); assert.equal(result.source, "embedded");
});
it("does not clear heartbeat after a thrown stop", async () => {
  const control = await load(); h.state.loop.running = true; h.stop.mockImplementationOnce(() => { throw h.marker; }); await assert.rejects(control.stopMatcherProcess(), e => e === h.marker); assert.deepEqual(names(), ["loop", "stop"]);
});
it("preserves completed stop effects when heartbeat clearing throws", async () => {
  const control = await load(); h.state.loop.running = true; h.state.failAt = "clear"; await assert.rejects(control.stopMatcherProcess(), e => e === h.marker); assert.equal(h.stop.mock.calls.length, 1);
});
it("does not await a stop result before clearing and spreading it", async () => {
  const control = await load(); h.state.loop.running = true; h.stop.mockReturnValueOnce(Promise.resolve({ ok: true, stopped: true })); assert.deepEqual(await control.stopMatcherProcess(), { source: "embedded" }); assert.deepEqual(names(), ["loop", "stop", "clear"]);
});
it("does not deduplicate concurrent startup requests itself", async () => {
  const control = await load(); await Promise.all([control.startMatcherProcess(), control.startMatcherProcess()]); assert.equal(h.start.mock.calls.length, 2);
});
it("returns state identity and evaluates PID only for a running state", async () => {
  const control = await load(); const state = { running: false, get pid() { throw h.marker; } }; h.state.loop = state; assert.equal(control.getEmbeddedMatcherState(), state); assert.equal(control.isManagedByServer(), false); assert.equal(control.getManagedMatcherPid(), null); state.running = true; assert.throws(() => control.getManagedMatcherPid(), e => e === h.marker);
});
it("preserves repeated remote PID getter reads during coercion, message and payload", async () => {
  const control = await load(); let reads = 0; h.state.sanitize = { get pid() { return ++reads; } }; const result = await control.startMatcherProcess(); assert.equal(reads, 3); assert.match(result.error, /PID 2/); assert.equal(result.pid, 3);
});
it("keeps spread getter timing after heartbeat clearing", async () => {
  const control = await load(); h.state.loop.running = true; h.stop.mockReturnValueOnce({ get ok() { assert.equal(names().at(-1), "clear"); throw h.marker; } }); await assert.rejects(control.stopMatcherProcess(), e => e === h.marker); assert.deepEqual(names(), ["loop", "stop", "clear"]);
});
