import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it, vi } from "vitest";

const probe = vi.hoisted(() => ({ dead: new Set() }));
vi.mock("node:child_process", () => ({
  execFileSync: (_command, args) => {
    const pid = Number(args[1].slice(7));
    return probe.dead.has(pid) ? "no process" : String(pid);
  },
}));
import { HEARTBEAT_PATH, COMPOSER_HEARTBEAT_PATH } from "../lib/heartbeat.ts";
import { assertComposerMayWrite, isForceWriteEnabled, withMatcherWriteLock } from "../lib/write_guard.ts";

const now = 1800000000000;
const other = process.pid + 12345;
const originalEnv = Object.fromEntries(["MATCH_COMPOSER_FORCE_WRITE", "MATCH_COMPOSER_ALLOW_MULTI"].map(key => [key, process.env[key]]));
function write(file, fields) {
  fs.writeFileSync(file, JSON.stringify({ pid: other, lastRun: now, intervalMs: 30000, wrote: true, ...fields }));
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  assert.equal(path.dirname(path.dirname(HEARTBEAT_PATH)), path.resolve(os.tmpdir()));
  assert.match(path.basename(path.dirname(HEARTBEAT_PATH)), /^changmen-test-heartbeat-/);
  assert.equal(path.dirname(COMPOSER_HEARTBEAT_PATH), path.dirname(HEARTBEAT_PATH));
  delete process.env.MATCH_COMPOSER_FORCE_WRITE;
  delete process.env.MATCH_COMPOSER_ALLOW_MULTI;
  probe.dead.clear();
  vi.spyOn(Date, "now").mockReturnValue(now);
  vi.spyOn(process, "kill").mockImplementation(pid => {
    if (probe.dead.has(pid)) throw Object.assign(Error("dead fixture"), { code: "ESRCH" });
    return true;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const file of [HEARTBEAT_PATH, COMPOSER_HEARTBEAT_PATH]) if (fs.existsSync(file)) fs.unlinkSync(file);
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

describe("write guard behavior preserved during TS migration", () => {
  it("requires the exact trimmed force flag and bypasses before reading options", () => {
    for (const value of ["", "0", "true", "01", "1x"]) {
      process.env.MATCH_COMPOSER_FORCE_WRITE = value;
      assert.equal(isForceWriteEnabled(), false);
      assert.equal(assertComposerMayWrite().ok, false);
    }
    process.env.MATCH_COMPOSER_FORCE_WRITE = " 1 ";
    assert.equal(isForceWriteEnabled(), true);
    assert.deepEqual(assertComposerMayWrite(null), { ok: true });
  });

  it("rejects an independent writer before any heartbeat IO", () => {
    vi.spyOn(fs, "existsSync").mockImplementation(() => { throw Error("must not read"); });
    const result = assertComposerMayWrite();
    assert.equal(result.ok, false);
    assert.match(result.reason, /独立 MATCH_COMPOSER_WRITE/);
  });

  it("still blocks another composer while skipping its own matcher", () => {
    write(HEARTBEAT_PATH, { pid: process.pid });
    write(COMPOSER_HEARTBEAT_PATH, {});
    const result = assertComposerMayWrite({ skipMatcherHeartbeat: true });
    assert.equal(result.ok, false);
    assert.match(result.reason, /另一 composer/);
    assert.equal(Object.hasOwn(result, "heartbeat"), false);
  });

  it("prioritizes another matcher and includes its original parsed metadata", () => {
    write(HEARTBEAT_PATH, { tag: { keep: 7 } });
    write(COMPOSER_HEARTBEAT_PATH, {});
    const result = assertComposerMayWrite({ skipMatcherHeartbeat: true });
    assert.equal(result.ok, false);
    assert.match(result.reason, /另一 matcher/);
    assert.deepEqual(result.heartbeat.tag, { keep: 7 });
    assert.equal(result.heartbeat.pid, other);
  });

  it("clears dead matcher and composer heartbeats before allowing a writer", () => {
    probe.dead.add(other);
    write(HEARTBEAT_PATH, {});
    write(COMPOSER_HEARTBEAT_PATH, {});
    assert.deepEqual(assertComposerMayWrite({ skipMatcherHeartbeat: true }), { ok: true });
    assert.equal(fs.existsSync(HEARTBEAT_PATH), false);
    assert.equal(fs.existsSync(COMPOSER_HEARTBEAT_PATH), false);
  });

  it("keeps the composer strict 90-second boundary and treats future heartbeats as active", () => {
    for (const [age, blocked] of [[90000, false], [89999, true], [-1, true]]) {
      write(COMPOSER_HEARTBEAT_PATH, { lastRun: now - age });
      assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, !blocked);
    }
  });

  it("keeps matcher equality at 2.5 intervals active", () => {
    write(HEARTBEAT_PATH, { lastRun: now - 75000 });
    assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, false);
    write(HEARTBEAT_PATH, { lastRun: now - 75001 });
    assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, true);
  });

  it("requires wrote truthiness for composer blocking", () => {
    for (const wrote of [false, 0, null, "", true, "false", [], {}]) {
      write(COMPOSER_HEARTBEAT_PATH, { wrote });
      assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, !wrote);
    }
  });

  it("only exact ALLOW_MULTI=1 bypasses composer and never bypasses another matcher", () => {
    write(COMPOSER_HEARTBEAT_PATH, {});
    for (const flag of [" 1 ", "true", "01", ""]) {
      process.env.MATCH_COMPOSER_ALLOW_MULTI = flag;
      assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, false);
    }
    process.env.MATCH_COMPOSER_ALLOW_MULTI = "1";
    assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, true);
    write(HEARTBEAT_PATH, {});
    assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, false);
  });

  it("tolerates malformed files and read errors", () => {
    for (const file of [HEARTBEAT_PATH, COMPOSER_HEARTBEAT_PATH]) fs.writeFileSync(file, "{bad");
    assert.deepEqual(assertComposerMayWrite({ skipMatcherHeartbeat: true }), { ok: true });
    vi.spyOn(fs, "readFileSync").mockImplementation(() => { throw Error("read fixture"); });
    assert.deepEqual(assertComposerMayWrite({ skipMatcherHeartbeat: true }), { ok: true });
  });

  it("preserves blocking when a dead composer file cannot be removed", () => {
    probe.dead.add(other);
    write(COMPOSER_HEARTBEAT_PATH, {});
    vi.spyOn(fs, "unlinkSync").mockImplementation(() => { throw Error("unlink fixture"); });
    assert.equal(assertComposerMayWrite({ skipMatcherHeartbeat: true }).ok, false);
    assert.equal(fs.existsSync(COMPOSER_HEARTBEAT_PATH), true);
  });

  it("preserves repeated option reads, including the legacy fallback branch", () => {
    write(HEARTBEAT_PATH, {});
    let reads = 0;
    const opts = { get skipMatcherHeartbeat() { return ++reads === 1; } };
    const result = assertComposerMayWrite(opts);
    assert.equal(reads, 2);
    assert.equal(result.ok, false);
    assert.match(result.reason, /^matcher 心跳仍活跃/);
  });

  it("enters callbacks asynchronously and serializes all callers in FIFO order", async () => {
    const gate = deferred(), entered = deferred(), calls = [];
    const a = withMatcherWriteLock(async () => { calls.push("a:start"); entered.resolve(); await gate.promise; calls.push("a:end"); return "A"; });
    const b = withMatcherWriteLock(() => { calls.push("b"); return "B"; });
    const c = withMatcherWriteLock(() => { calls.push("c"); return "C"; });
    assert.deepEqual(calls, []);
    await entered.promise;
    assert.deepEqual(calls, ["a:start"]);
    gate.resolve();
    assert.deepEqual(await Promise.all([a, b, c]), ["A", "B", "C"]);
    assert.deepEqual(calls, ["a:start", "a:end", "b", "c"]);
  });

  it("releases after synchronous and asynchronous errors, preserving error identity", async () => {
    for (const asyncFailure of [false, true]) {
      const failure = Error("write fixture");
      const first = withMatcherWriteLock(() => { if (asyncFailure) return Promise.reject(failure); throw failure; });
      const second = withMatcherWriteLock(() => "next");
      await assert.rejects(first, error => error === failure);
      assert.equal(await second, "next");
    }
  });

  it("assimilates thenables and returns the original resolved object", async () => {
    const value = { revision: 7 }, calls = [];
    const result = await withMatcherWriteLock(() => ({ then(resolve) { calls.push("then"); resolve(value); } }));
    assert.equal(result, value);
    assert.deepEqual(calls, ["then"]);
    assert.equal(await withMatcherWriteLock(() => undefined), undefined);
  });
});
