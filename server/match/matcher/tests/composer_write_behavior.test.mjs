import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], ready: true, failAt: null, marker: Error("write fixture"), write: vi.fn(), invalidate: vi.fn(), risk: vi.fn(), publish: vi.fn(), patch: vi.fn() }));
vi.mock("@changmen/db", () => ({ isMatcherStoreReady: () => { h.trace.push("ready"); return h.ready; }, writeClientMatchesAsync: h.write }));
vi.mock("@changmen/db/client_match_snapshot.js", () => ({ invalidateClientMatchSnapshot: h.invalidate }));
vi.mock("../ray_prematch_result_guard.ts", () => ({ filterRayRiskMatches: h.risk }));
vi.mock("../runtime_ports.ts", () => ({ publishCommittedClientMatches: h.publish, collectorRuntime: { patchCollectorMatchClientIds: h.patch } }));
import { writeClientMatches } from "../compose/io/write.ts";
beforeEach(() => {
  vi.restoreAllMocks(); vi.spyOn(console, "warn").mockImplementation(() => {}); h.trace = []; h.ready = true; h.failAt = null;
  for (const [name, fn] of [["write", h.write], ["invalidate", h.invalidate], ["risk", h.risk], ["publish", h.publish], ["patch", h.patch]]) fn.mockReset().mockImplementation(() => { h.trace.push(name); if (h.failAt === name) throw h.marker; });
});
const active = () => ({ ID: 7, Title: "live", Matchs: { RAY: "r" }, Bets: [{ ID: 10 }] });
const written = () => h.write.mock.calls[0][0];
const patched = () => h.patch.mock.calls[0][0];
it("commits before invalidation, risk persistence, publication and memory patch", async () => {
  assert.deepEqual(await writeClientMatches([active()], 5000), { wrote: true, builtAt: 5000 }); assert.deepEqual(h.trace, ["ready", "write", "invalidate", "risk", "publish", "patch"]);
});
it("waits for the DB promise before any post-commit effects", async () => {
  let release; h.write.mockImplementation(() => { h.trace.push("write"); return new Promise(resolve => { release = resolve; }); }); const pending = writeClientMatches([active()], 5000); assert.deepEqual(h.trace, ["ready", "write"]); release(); await pending; assert.deepEqual(h.trace.slice(2), ["invalidate", "risk", "publish", "patch"]);
});
it("rejects an unavailable store before inspecting inputs", async () => {
  h.ready = false; await assert.rejects(writeClientMatches(null, 5000, null), /数据库未配置/); assert.deepEqual(h.trace, ["ready"]);
});
it("stops all post-commit effects after a failed transaction", async () => {
  h.failAt = "write"; await assert.rejects(writeClientMatches([active()], 5000), value => value === h.marker); assert.deepEqual(h.trace, ["ready", "write"]);
});
it("propagates snapshot invalidation failure after the committed transaction", async () => {
  h.failAt = "invalidate"; await assert.rejects(writeClientMatches([active()], 5000), value => value === h.marker); assert.deepEqual(h.trace, ["ready", "write", "invalidate"]);
});
it("still publishes and patches after risk persistence fails", async () => {
  h.failAt = "risk"; assert.equal((await writeClientMatches([active()], 5000)).wrote, true); assert.deepEqual(h.trace.slice(-3), ["risk", "publish", "patch"]); assert.match(console.warn.mock.calls[0][0], /RAY risk identities/);
});
it("still patches after publication fails", async () => {
  h.failAt = "publish"; assert.equal((await writeClientMatches([active()], 5000)).wrote, true); assert.equal(h.trace.at(-1), "patch"); assert.match(console.warn.mock.calls[0][0], /publish committed snapshot/);
});
it("waits for publication before memory patching", async () => {
  let release; h.publish.mockImplementation(() => { h.trace.push("publish"); return new Promise(resolve => { release = resolve; }); }); const pending = writeClientMatches([active()], 5000); await vi.waitFor(() => assert.equal(typeof release, "function")); assert.equal(h.patch.mock.calls.length, 0); release(); await pending; assert.equal(h.patch.mock.calls.length, 1);
});
it("retains success when the memory patch throws", async () => {
  h.failAt = "patch"; assert.deepEqual(await writeClientMatches([active()], 5000), { wrote: true, builtAt: 5000 }); assert.match(console.warn.mock.calls[0][0], /patchCollectorMatchClientIds/);
});
it("does not await the memory patch return value", async () => {
  h.patch.mockReturnValue(Object.defineProperty({}, "then", { get() { throw h.marker; } })); assert.equal((await writeClientMatches([active()], 5000)).wrote, true); assert.equal(console.warn.mock.calls.length, 0);
});
it("uses sticky and existing rows as lifecycle-only endings while fully inserting new endings", async () => {
  const rows = [{ ID: 1 }, { ID: 2 }, { ID: 3 }]; await writeClientMatches([], 5000, { endedRows: rows, stickyEndedIds: new Set(["1"]), existingClientRows: [{ id: 2, matchs: { OB: "old" } }] });
  assert.deepEqual(written().markEndedIds, [1, 2]); assert.deepEqual(written().endedRows.map(row => row.id), [3]); assert.equal(written().endedRows[0].ended_at, 5000); assert.equal(patched()[0], rows[0]); assert.equal(patched()[1].Matchs.OB, "old");
});
it("ignores invalid ending IDs in the DB payload but preserves all ending rows in the memory patch", async () => {
  const endedRows = [{ ID: 0 }, { ID: -1 }, { ID: "bad" }, { ID: Infinity }, { ID: 1.5 }]; await writeClientMatches([], 5000, { endedRows }); assert.deepEqual(written().endedRows.map(row => row.id), [1.5]); assert.equal(patched().length, 5); assert.equal(patched()[0], endedRows[0]);
});
it("merges old source associations first and current associations last without mutating either", async () => {
  const row = active(), old = { id: 7, matchs: { OB: "old", RAY: "old" } }, bets = row.Bets; await writeClientMatches([row], 5000, { existingClientRows: [old] }); assert.deepEqual(written().activeRows[0].matchs, { OB: "old", RAY: "r" }); assert.deepEqual(old.matchs, { OB: "old", RAY: "old" }); assert.deepEqual(row.Matchs, { RAY: "r" }); assert.equal(written().activeRows[0].bets, bets); assert.equal(patched()[0], row);
});
it("uses the last existing row for duplicate numeric IDs", async () => {
  await writeClientMatches([active()], 5000, { existingClientRows: [{ id: "07", matchs: { OB: "first" } }, { id: 7, matchs: { OB: "last" } }] }); assert.equal(written().activeRows[0].matchs.OB, "last");
});
it("preserves explicit gap ID order and duplicates in both DB and memory payloads", async () => {
  await writeClientMatches([], 5000, { markEndedIds: ["8", 8, 9], existingClientRows: [{ id: 8, matchs: { OB: "o" } }] }); assert.deepEqual(written().markEndedIds, ["8", 8, 9]); assert.deepEqual(patched().map(row => row.ID), [8, 8]);
});
it("suppresses gap patch rows already present in raw ended rows", async () => {
  await writeClientMatches([], 5000, { endedRows: [{ ID: "8" }], markEndedIds: [8, 8], existingClientRows: [{ id: 8, matchs: { OB: "old" } }] }); assert.deepEqual(written().markEndedIds, [8, 8, 8]); assert.equal(patched().length, 1); assert.equal(patched()[0].ID, "8");
});
it("retains separate DB and memory alias precedence for old source maps", async () => {
  const old = { ID: 7, Matchs: { OB: "wire" } }; await writeClientMatches([active()], 5000, { endedRows: [{ ID: 7 }], existingClientRows: [old] }); assert.deepEqual(written().activeRows[0].matchs, { RAY: "r" }); assert.deepEqual(patched()[1].Matchs, { OB: "wire" }); assert.deepEqual(h.risk.mock.calls[0][0].at(-1), { ID: undefined, Matchs: {} });
});
it("keeps empty stored source maps ahead of stored wire fallback for ended rows", async () => {
  await writeClientMatches([], 5000, { endedRows: [{ ID: 7 }], existingClientRows: [{ id: 7, matchs: {}, Matchs: { OB: "wire" } }] }); assert.deepEqual(patched()[0].Matchs, {});
});
it("passes committed active and old stored identities to risk persistence", async () => {
  const old = { id: 8, matchs: { OB: "old" } }; await writeClientMatches([active()], 5000, { existingClientRows: [old] }); assert.deepEqual(h.risk.mock.calls[0][0], [{ ID: 7, Matchs: { RAY: "r" } }, { ID: 8, Matchs: { OB: "old" } }]);
});
it("retains direct err.message behavior for primitive post-commit failures", async () => {
  h.risk.mockImplementation(() => { throw null; }); await assert.rejects(writeClientMatches([active()], 5000), TypeError); assert.equal(h.publish.mock.calls.length, 0); assert.equal(h.patch.mock.calls.length, 0);
});
it("retains getter failures before starting a transaction", async () => {
  const row = Object.defineProperty({}, "ID", { get() { throw h.marker; } }); await assert.rejects(writeClientMatches([row], 5000), value => value === h.marker); assert.equal(h.write.mock.calls.length, 0);
});
it("does not alter frozen input rows and containers", async () => {
  const row = Object.freeze(active()), old = Object.freeze({ id: 7, matchs: Object.freeze({ OB: "o" }) }); await writeClientMatches(Object.freeze([row]), 5000, Object.freeze({ existingClientRows: Object.freeze([old]), endedRows: Object.freeze([]) })); assert.equal(patched()[0], row); assert.deepEqual(written().activeRows[0].matchs, { OB: "o", RAY: "r" });
});
