import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ revision: vi.fn(), load: vi.fn(), set: vi.fn(), compose: vi.fn(), invalidate: vi.fn(), reset: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchTeamMapsRevision: mocks.revision }));
vi.mock("@changmen/match-identity", () => ({ setTeamPlugin: mocks.set }));
vi.mock("@changmen/team-resolver/team_db", () => ({ loadAndCreatePlugin: mocks.load }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: mocks.invalidate }));
vi.mock("../compose/compose_once.ts", () => ({ composeOnce: mocks.compose }));
vi.mock("../compose/io/snapshot.ts", () => ({ resetTeamPluginCache: mocks.reset }));
vi.mock("../lib/env.ts", () => ({}));
import { matchMergeOnce as merge, ensureTeamPlugin as ensure, resetTeamPluginCache as reset, invalidateTeamPlugin as invalidate } from "../ops/match_merge_once.ts";

function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
const result = () => ({ matchCount: 3, builtAt: 123, projectStats: { locked: 1, unlocked: 2 }, alignStats: { alignedById: 1, alignedByName: 2 }, endedCount: 0 });
beforeEach(() => {
  vi.restoreAllMocks();
  for (const fn of Object.values(mocks)) fn.mockReset();
  reset(); mocks.revision.mockResolvedValue("r1"); mocks.load.mockResolvedValue({ tag: "plugin" }); mocks.compose.mockResolvedValue(result());
  vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("single merge scheduling behavior preserved during TS migration", () => {
  it("passes the exact canonical write options and projects the existing result", async () => {
    const value = { ...result(), matchIdBackfill: { updated: 1 }, teamReg: { registered: 2 }, nameSync: { updated: 1 } }; mocks.compose.mockResolvedValue(value);
    const output = await merge();
    assert.deepEqual(mocks.compose.mock.calls, [[{ write: true, registerTeams: true, viaMatcherWriter: true }]]);
    assert.equal(output.projectStats, value.projectStats); assert.equal(output.alignStats, value.alignStats); assert.equal(output.matchIdBackfill, value.matchIdBackfill);
    assert.equal(output.writer, "composer"); assert.equal(output.sideEngine, "composer"); assert.equal(output.hotCollector, null);
    assert.deepEqual(mocks.invalidate.mock.calls, [[["clientMatches"]], [["platformMatches"]]]);
  });
  it("keeps Date.now and align/ended fallback truthiness", async () => {
    vi.spyOn(Date, "now").mockReturnValue(999);
    mocks.compose.mockResolvedValue({ matchCount: 0, builtAt: 0, alignStats: null, endedCount: NaN });
    const value = await merge(); assert.equal(value.builtAt, 999); assert.equal(value.endedCount, 0);
    assert.deepEqual(value.alignStats, { alignedById: 0, alignedByName: 0 });
  });
  it("ordinary concurrent calls reuse one composition and its result reference", async () => {
    const gate = deferred(); mocks.compose.mockReturnValue(gate.promise);
    const a = merge(), b = merge(); await vi.waitFor(() => assert.equal(mocks.compose.mock.calls.length, 1));
    gate.resolve(result()); const [x, y] = await Promise.all([a, b]); assert.equal(x, y);
  });
  it("afterInFlight starts a new composition only after the first completes", async () => {
    const gate = deferred(); mocks.compose.mockReturnValueOnce(gate.promise).mockResolvedValueOnce({ ...result(), builtAt: 456 });
    const a = merge(), b = merge({ afterInFlight: true });
    await vi.waitFor(() => assert.equal(mocks.compose.mock.calls.length, 1)); gate.resolve(result());
    const [x, y] = await Promise.all([a, b]); assert.equal(x.builtAt, 123); assert.equal(y.builtAt, 456); assert.notEqual(x, y);
  });
  it("multiple afterInFlight callers share the next flight", async () => {
    const gate = deferred(); mocks.compose.mockReturnValueOnce(gate.promise).mockResolvedValue(result());
    const a = merge(), b = merge({ afterInFlight: true }), c = merge({ afterInFlight: true });
    gate.resolve(result()); const [x, y, z] = await Promise.all([a, b, c]);
    assert.equal(mocks.compose.mock.calls.length, 2); assert.equal(y, z); assert.notEqual(x, y);
  });
  it("failed in-flight work rejects waiters without scheduling another write and allows retry", async () => {
    const gate = deferred(), failure = Error("compose fixture"); mocks.compose.mockReturnValueOnce(gate.promise).mockResolvedValue(result());
    const a = merge(), b = merge({ afterInFlight: true });
    const results = Promise.allSettled([a, b]); gate.reject(failure);
    for (const outcome of await results) assert.equal(outcome.reason, failure);
    assert.equal(mocks.compose.mock.calls.length, 1); await merge(); assert.equal(mocks.compose.mock.calls.length, 2);
  });
  it("invalidation failure rejects the flight, stops later effects and releases it", async () => {
    const failure = Error("invalidate fixture"); mocks.invalidate.mockImplementationOnce(() => { throw failure; });
    await assert.rejects(merge(), error => error === failure); await merge(); assert.equal(mocks.compose.mock.calls.length, 2);
  });
  it("keeps output log text and only logs ended movement for positive counts", async () => {
    mocks.compose.mockResolvedValue({ ...result(), endedCount: 2 }); await merge();
    assert.deepEqual(console.log.mock.calls, [["[matchMerge] writer=composer 已结束移出活跃列表 2 场"], ["[matchMerge] writer=composer matches=3 locked=1 unlocked=2 alignId=1 alignName=2"]]);
  });
  it("checks revision on every ensure but loads and installs once for a stable revision", async () => {
    await ensure(); await ensure(); assert.equal(mocks.revision.mock.calls.length, 2); assert.equal(mocks.load.mock.calls.length, 1); assert.equal(mocks.set.mock.calls.length, 1);
  });
  it("reloads plugin when revision changes and preserves plugin reference", async () => {
    const plugin = {}; mocks.load.mockResolvedValue(plugin); await ensure(); mocks.revision.mockResolvedValue("r2"); await ensure();
    assert.equal(mocks.load.mock.calls.length, 2); assert.equal(mocks.set.mock.calls[1][0], plugin);
    assert.deepEqual(console.log.mock.calls, [["[matchMerge] team-resolver 映射变更 r1 → r2，重载"]]);
  });
  it("retains a loaded plugin when revision is unavailable or revision fetch fails", async () => {
    await ensure(); mocks.revision.mockResolvedValueOnce(null).mockRejectedValueOnce(Error("revision fixture")); await ensure(); await ensure();
    assert.equal(mocks.load.mock.calls.length, 1); assert.deepEqual(console.warn.mock.calls, [["[matchMerge] fetchTeamMapsRevision:", "revision fixture"]]);
  });
  it("shares plugin loading for concurrent ensure calls at the same revision", async () => {
    const gate = deferred(); mocks.load.mockReturnValue(gate.promise); const a = ensure(), b = ensure();
    await vi.waitFor(() => assert.equal(mocks.load.mock.calls.length, 1)); gate.resolve({}); await Promise.all([a, b]); assert.equal(mocks.set.mock.calls.length, 1);
  });
  it("plugin load failure is swallowed and retries when a known revision is observed", async () => {
    mocks.load.mockRejectedValueOnce(Error("load fixture")).mockResolvedValue({}); await ensure(); await ensure();
    assert.equal(mocks.load.mock.calls.length, 2); assert.deepEqual(console.warn.mock.calls, [["[matchMerge] team-resolver 加载失败:", "load fixture"]]);
  });
  it("null revision after a failed load preserves the existing ready promise", async () => {
    mocks.load.mockRejectedValueOnce(Error("load fixture")); await ensure(); mocks.revision.mockResolvedValue(null); await ensure();
    assert.equal(mocks.load.mock.calls.length, 1);
  });
  it("setter failure is handled like plugin load failure and reset forces another load", async () => {
    mocks.set.mockImplementationOnce(() => { throw Error("set fixture"); }); await ensure(); reset(); await ensure(); assert.equal(mocks.load.mock.calls.length, 2);
  });
  it("invalidation returns immediately and resets the composer cache asynchronously", async () => {
    await ensure(); assert.equal(invalidate(), undefined);
    await vi.waitFor(() => assert.equal(mocks.reset.mock.calls.length, 1)); await ensure(); assert.equal(mocks.load.mock.calls.length, 2);
  });
});
