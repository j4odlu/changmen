import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ events: [], fetch: vi.fn(), end: vi.fn(), clear: vi.fn(), remove: vi.fn(), invalidate: vi.fn(), merge: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchClientMatchRow: mocks.fetch, forceEndClientMatch: mocks.end, clearClientMatchEndedAt: mocks.clear }));
vi.mock("../runtime_ports.ts", () => ({ removeClientMatchFromMemory: mocks.remove }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: mocks.invalidate }));
vi.mock("../ops/match_merge_once.ts", () => ({ matchMergeOnce: mocks.merge }));
vi.mock("../lib/env.ts", () => ({}));
import { withMatcherWriteLock } from "../lib/write_guard.ts";
import { forceEndClientMatch as end, clientMatchToHistory as archive } from "../ops/delete_client_match.ts";
import { restoreClientMatch as restore } from "../ops/restore_client_match.ts";
beforeEach(() => {
  mocks.events.length = 0;
  mocks.fetch.mockReset().mockImplementation(async (...args) => { mocks.events.push(["fetch", ...args]); return { title: "old", ended_at: 1 }; });
  mocks.end.mockReset().mockImplementation(async id => { mocks.events.push(["end", id]); return { alreadyEnded: false, ended_at: 123 }; });
  mocks.clear.mockReset().mockImplementation(async id => { mocks.events.push(["clear", id]); });
  mocks.remove.mockReset().mockImplementation(id => { mocks.events.push(["remove", id]); });
  mocks.invalidate.mockReset().mockImplementation(keys => { mocks.events.push(["invalidate", keys]); });
  mocks.merge.mockReset().mockImplementation(async opts => { mocks.events.push(["merge", opts]); return { tag: "merged" }; });
});

describe("manual lifecycle behavior preserved during TS migration", () => {
  it("rejects invalid IDs before taking any database action", async () => {
    for (const operation of [end, archive, restore]) for (const id of [undefined, NaN, Infinity, "bad"]) await assert.rejects(operation(id), { message: "无效的赛事 ID" });
    assert.deepEqual(mocks.events, []);
  });
  it("preserves finite numeric ID conversion without introducing positive-ID filtering", async () => {
    for (const id of [0, -1, 1.5, null, "", false, "7"]) assert.equal((await end(id)).id, Number(id));
  });
  it("missing matches fail before writes and release the lock", async () => {
    for (const operation of [end, restore]) {
      mocks.fetch.mockResolvedValueOnce(null);
      await assert.rejects(operation(7), { message: "赛事不存在" });
      assert.equal(await withMatcherWriteLock(() => "next"), "next");
    }
    assert.equal(mocks.end.mock.calls.length, 0); assert.equal(mocks.clear.mock.calls.length, 0);
  });
  it("end preserves the exact call order, invalidation key order and legacy response", async () => {
    const merged = { count: 3 }; mocks.merge.mockImplementation(async opts => { mocks.events.push(["merge", opts]); return merged; });
    const result = await end("7");
    assert.deepEqual(mocks.events, [["fetch", 7, "id, title, matchs, ended_at"], ["end", 7], ["remove", 7], ["invalidate", ["platformMatches", "clientMatches"]], ["merge", { afterInFlight: true }]]);
    assert.deepEqual(result, { ok: true, id: 7, title: "old", ended: true, archived: true, alreadyEnded: false, ended_at: 123, platformMatchesDeleted: 0, deletedPlatforms: [], matchMerge: merged });
    assert.equal(result.matchMerge, merged);
  });
  it("keeps the archive wrapper, alreadyEnded truthiness and empty title fallback", async () => {
    mocks.fetch.mockResolvedValue({ title: "", ended_at: 1 });
    mocks.end.mockResolvedValue({ alreadyEnded: "false", ended_at: 0 });
    const result = await archive(7);
    assert.equal(result.archived, true); assert.equal(result.alreadyEnded, true);
    assert.equal(result.ended_at, 0); assert.equal(result.title, "");
  });
  it("waits for end persistence before removing memory and invalidating cache", async () => {
    let release, entered;
    const started = new Promise(resolve => { entered = resolve; });
    mocks.end.mockImplementation(() => { entered(); return new Promise(resolve => { release = resolve; }); });
    const pending = end(7); await started;
    assert.equal(mocks.remove.mock.calls.length, 0); assert.equal(mocks.invalidate.mock.calls.length, 0);
    release({ ended_at: 123 }); await pending;
    assert.equal(mocks.remove.mock.calls.length, 1);
  });
  it("end failures stop later effects and retain the original rejection", async () => {
    const failure = Error("write fixture"); mocks.end.mockRejectedValue(failure);
    await assert.rejects(end(7), error => error === failure);
    assert.equal(mocks.remove.mock.calls.length, 0); assert.equal(mocks.invalidate.mock.calls.length, 0); assert.equal(mocks.merge.mock.calls.length, 0);
    assert.equal(await withMatcherWriteLock(() => "next"), "next");
  });
  it("a memory-removal failure stops invalidation and merge after persistence", async () => {
    mocks.remove.mockImplementation(() => { throw Error("remove fixture"); });
    await assert.rejects(end(7), /remove fixture/);
    assert.equal(mocks.end.mock.calls.length, 1); assert.equal(mocks.invalidate.mock.calls.length, 0); assert.equal(mocks.merge.mock.calls.length, 0);
  });
  it("cache invalidation failures stop merge and release the lock", async () => {
    mocks.invalidate.mockImplementation(() => { throw Error("cache fixture"); });
    await assert.rejects(end(7), /cache fixture/);
    assert.equal(mocks.merge.mock.calls.length, 0);
    assert.equal(await withMatcherWriteLock(() => 9), 9);
  });
  it("merge starts after releasing the write lock and propagates its failure", async () => {
    const failure = Error("merge fixture");
    mocks.merge.mockImplementation(async () => { assert.equal(await withMatcherWriteLock(() => 9), 9); throw failure; });
    await assert.rejects(end(7), error => error === failure);
    assert.equal(mocks.end.mock.calls.length, 1);
  });
  it("visible restore returns immediately without clearing, invalidating, merging or rereading", async () => {
    mocks.fetch.mockResolvedValue({ title: null, ended_at: null });
    assert.deepEqual(await restore(7), { ok: true, id: 7, title: "", alreadyVisible: true, matchMerge: null });
    assert.equal(mocks.fetch.mock.calls.length, 1); assert.equal(mocks.clear.mock.calls.length, 0); assert.equal(mocks.invalidate.mock.calls.length, 0); assert.equal(mocks.merge.mock.calls.length, 0);
  });
  it("zero, false and empty ended_at remain ended values requiring restore", async () => {
    for (const ended_at of [0, false, ""]) {
      mocks.fetch.mockResolvedValueOnce({ title: "old", ended_at }).mockResolvedValueOnce({ title: "after", ended_at: null });
      const result = await restore(7); assert.equal(result.restored, true); assert.equal(result.reEnded, false);
    }
    assert.equal(mocks.clear.mock.calls.length, 3);
  });
  it("restore preserves clear/invalidate/merge/reread order and after-title precedence", async () => {
    mocks.fetch.mockImplementationOnce(async (...args) => { mocks.events.push(["fetch", ...args]); return { title: "old", ended_at: 1 }; })
      .mockImplementationOnce(async (...args) => { mocks.events.push(["fetch", ...args]); return { title: "after", ended_at: 0 }; });
    const result = await restore(7);
    assert.deepEqual(mocks.events, [["fetch", 7, "id, title, ended_at"], ["clear", 7], ["invalidate", ["clientMatches", "platformMatches"]], ["merge", { afterInFlight: true }], ["fetch", 7, "id, title, ended_at"]]);
    assert.equal(result.title, "after"); assert.equal(result.reEnded, true);
  });
  it("missing post-merge rows and empty post-merge titles retain old-title fallback", async () => {
    for (const after of [null, { title: "", ended_at: null }]) {
      mocks.fetch.mockResolvedValueOnce({ title: "old", ended_at: 1 }).mockResolvedValueOnce(after);
      const result = await restore(7); assert.equal(result.title, "old"); assert.equal(result.reEnded, false);
    }
  });
  it("restore persistence failure stops invalidation and merge", async () => {
    const failure = Error("clear fixture"); mocks.clear.mockRejectedValue(failure);
    await assert.rejects(restore(7), error => error === failure);
    assert.equal(mocks.invalidate.mock.calls.length, 0); assert.equal(mocks.merge.mock.calls.length, 0);
  });
  it("preserves the original row reference when clear mutates the fetched snapshot", async () => {
    const cm = { title: "old", ended_at: 1 }; mocks.fetch.mockResolvedValue(cm);
    mocks.clear.mockImplementation(async () => { cm.ended_at = null; });
    const result = await restore(7);
    assert.equal(result.alreadyVisible, true); assert.equal(result.matchMerge, null); assert.equal(mocks.merge.mock.calls.length, 0);
    assert.equal(mocks.invalidate.mock.calls.length, 1);
  });
});
