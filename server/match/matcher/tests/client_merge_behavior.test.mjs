import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), bind: vi.fn(), reassign: vi.fn(), remove: vi.fn(), patch: vi.fn(), invalidate: vi.fn(), merge: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchClientMatchRow: mocks.fetch, setPlatformMatchId: mocks.bind, reassignPlatformMatchIds: mocks.reassign, deleteClientMatchRow: mocks.remove }));
vi.mock("../runtime_ports.ts", () => ({ collectorRuntime: { patchCollectorMatchClientIds: mocks.patch } }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: mocks.invalidate }));
vi.mock("../ops/match_merge_once.ts", () => ({ matchMergeOnce: mocks.merge }));
import { mergeClientMatches as merge, previewMergeClientMatches as preview } from "../ops/merge_client_matches.ts";
const input = { sourceClientMatchId: "7", targetClientMatchId: "8" };
let source, target, events, mergeResult;
beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  source = { title: "source", matchs: { OB: "o", RAY: 0 } };
  target = { title: "target", matchs: { RAY: "0", PM: "p" } };
  events = []; mergeResult = { tag: "merged" };
  mocks.fetch.mockImplementation(async id => { events.push(["fetch", id]); return id === 7 ? source : target; });
  for (const key of ["bind", "reassign", "remove", "patch", "invalidate", "merge"])
    mocks[key].mockImplementation((...args) => { events.push([key, ...args]); return key === "merge" ? Promise.resolve(mergeResult) : undefined; });
});
describe("manual merge behavior preserved during TS migration", () => {
  it("preview preserves row map references, coercion and source-first platform order", async () => {
    const result = await preview(input);
    assert.equal(result.source.matchs, source.matchs); assert.equal(result.target.matchs, target.matchs);
    assert.deepEqual(result.mergedPlatforms, ["OB", "RAY", "PM"]); assert.equal(result.canMerge, true);
    assert.deepEqual(mocks.fetch.mock.calls, [[7, "id,title,game,game_id,start_time,matchs,bets"], [8, "id,title,game,game_id,start_time,matchs,bets"]]);
    assert.equal(mocks.bind.mock.calls.length, 0);
  });
  it("reads both rows before reporting a missing source", async () => {
    source = null; await assert.rejects(preview(input), /源赛事不存在/);
    assert.deepEqual(events, [["fetch", 7], ["fetch", 8]]);
  });
  it("a target fetch rejection takes precedence over missing-source validation", async () => {
    const error = Error("target read failed"); mocks.fetch.mockResolvedValueOnce(null).mockRejectedValueOnce(error);
    await assert.rejects(preview(input), value => value === error);
  });
  it("reports a missing target after source read", async () => {
    target = null; await assert.rejects(preview(input), /目标赛事不存在/);
  });
  it("rejects non-finite and identical coerced IDs before DB access", async () => {
    await assert.rejects(preview({ sourceClientMatchId: "bad", targetClientMatchId: 8 }), TypeError);
    await assert.rejects(merge({ sourceClientMatchId: "08", targetClientMatchId: 8 }), /不能合并同一条赛事/);
    assert.equal(mocks.fetch.mock.calls.length, 0);
  });
  it("retains finite zero, negative and fractional IDs without adding validation", async () => {
    for (const value of [null, "", false, -1, 1.5]) assert.equal((await preview({ sourceClientMatchId: value, targetClientMatchId: 8 })).sourceClientMatchId, Number(value));
  });
  it("uses nullish target checks and string comparison, including inherited bindings", async () => {
    source.matchs = { OB: 0, RAY: null, PM: "p" };
    target.matchs = Object.assign(Object.create({ PM: "other" }), { OB: "0", RAY: undefined });
    const result = await preview(input);
    assert.deepEqual(result.conflicts, [{ platform: "PM", sourceMatchId: "p", targetMatchId: "other" }]);
    assert.equal(result.canMerge, false);
  });
  it("conflicts stop all writes and retain platform order in the message", async () => {
    target.matchs = { OB: "other", RAY: 9 };
    await assert.rejects(merge(input), { message: "无法合并：OB、RAY 在两场赛事中指向不同 platform_match" });
    assert.deepEqual(events, [["fetch", 7], ["fetch", 8]]);
  });
  it("preserves truthy maps and falls back only for falsy maps and titles", async () => {
    source = { title: 0, matchs: false }; target = { title: null, matchs: "ab" };
    const result = await preview(input);
    assert.deepEqual(result.source.matchs, {}); assert.equal(result.target.matchs, "ab");
    assert.deepEqual(result.mergedPlatforms, ["0", "1"]); assert.equal(result.source.title, ""); assert.equal(result.target.title, "");
  });
  it("writes force bindings sequentially, reassigns then deletes, patches, invalidates and recomposes", async () => {
    const result = await merge(input);
    assert.deepEqual(events, [["fetch", 7], ["fetch", 8], ["bind", "OB", "o", 8, { force: true }], ["bind", "RAY", "0", 8, { force: true }], ["reassign", 7, 8], ["remove", 7], ["patch", [{ ID: 8, Matchs: { RAY: 0, PM: "p", OB: "o" } }]], ["invalidate", ["platformMatches", "clientMatches"]], ["merge", { afterInFlight: true }]]);
    assert.equal(result.matchMerge, mergeResult); assert.equal(result.ok, true);
    assert.equal(result.summary, "赛事 #7 已并入 #8（3 个平台）");
    assert.deepEqual(source.matchs, { OB: "o", RAY: 0 }); assert.deepEqual(target.matchs, { RAY: "0", PM: "p" });
  });
  it("continues after resolved DB binding flags without interpreting them", async () => {
    mocks.bind.mockResolvedValue({ updated: false, skipped: true, conflict: true });
    assert.equal((await merge(input)).ok, true); assert.equal(mocks.remove.mock.calls.length, 1);
  });
  it("awaits each DB binding before advancing to the next write", async () => {
    let release, entered;
    const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
    mocks.bind.mockImplementationOnce(async () => { entered(); await gate; });
    const pending = merge(input); await started;
    assert.equal(mocks.bind.mock.calls.length, 1); assert.equal(mocks.reassign.mock.calls.length, 0);
    release(); await pending; assert.equal(mocks.bind.mock.calls.length, 2);
  });
  it("does not await the collector patch return value", async () => {
    let thenCalls = 0; mocks.patch.mockReturnValue({ then() { thenCalls++; } });
    assert.equal((await merge(input)).ok, true); assert.equal(thenCalls, 0);
  });
  for (const [stage, lastEvent] of [["bind", "bind"], ["reassign", "reassign"], ["remove", "remove"], ["patch", "patch"], ["invalidate", "invalidate"], ["merge", "merge"]]) {
    it(`propagates ${stage} failure without continuing or rolling back earlier effects`, async () => {
      const error = Error(stage + " fixture");
      mocks[stage].mockImplementation((...args) => { events.push([stage, ...args]); throw error; });
      await assert.rejects(merge(input), value => value === error);
      assert.equal(events.at(-1)[0], lastEvent);
      if (stage === "bind") assert.equal(mocks.bind.mock.calls.length, 1);
      if (["patch", "invalidate", "merge"].includes(stage)) assert.equal(mocks.remove.mock.calls.length, 1);
    });
  }
  it("a later binding rejection retains earlier binding calls and never deletes the source", async () => {
    const error = Error("second binding fixture"); mocks.bind.mockResolvedValueOnce(undefined).mockRejectedValueOnce(error);
    await assert.rejects(merge(input), value => value === error);
    assert.equal(mocks.bind.mock.calls.length, 2); assert.equal(mocks.remove.mock.calls.length, 0);
  });
});
