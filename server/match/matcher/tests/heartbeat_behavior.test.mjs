import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it, vi } from "vitest";
import * as hb from "../lib/heartbeat.ts";

afterEach(() => {
  vi.restoreAllMocks();
  hb.clearMatcherHeartbeat();
  hb.clearComposerHeartbeat();
});

describe("heartbeat behavior preserved during TS migration", () => {
  it("isolates both files in the same owned temporary directory", () => {
    const directory = path.dirname(hb.HEARTBEAT_PATH);
    assert.equal(path.dirname(directory), path.resolve(os.tmpdir()));
    assert.match(path.basename(directory), /^changmen-test-heartbeat-/);
    assert.equal(path.dirname(hb.COMPOSER_HEARTBEAT_PATH), directory);
    assert.equal(path.basename(hb.HEARTBEAT_PATH), ".matcher-heartbeat.json");
    assert.equal(path.basename(hb.COMPOSER_HEARTBEAT_PATH), ".composer-heartbeat.json");
  });

  it("writes exact matcher defaults and key order", () => {
    vi.spyOn(Date, "now").mockReturnValue(1800000000000);
    hb.writeMatcherHeartbeat({});
    assert.equal(fs.readFileSync(hb.HEARTBEAT_PATH, "utf8"), JSON.stringify({
      pid: process.pid, mode: "embedded", lastRun: 1800000000000,
      intervalMs: 30000, matchCount: null, builtAt: null,
    }));
  });

  it("preserves zero count, empty build time and negative interval", () => {
    hb.writeMatcherHeartbeat({ pid: 0, matchCount: 0, builtAt: "", intervalMs: -1 });
    const value = hb.readMatcherHeartbeat();
    assert.equal(value.pid, 0);
    assert.equal(value.matchCount, 0);
    assert.equal(value.builtAt, "");
    assert.equal(value.intervalMs, -1);
    hb.writeMatcherHeartbeat({ intervalMs: 0 });
    assert.equal(hb.readMatcherHeartbeat().intervalMs, 30000);
  });

  it("writes composer defaults and boolean coercion without changing matcher", () => {
    hb.writeMatcherHeartbeat({ matchCount: 7 });
    const matcher = fs.readFileSync(hb.HEARTBEAT_PATH, "utf8");
    hb.writeComposerHeartbeat({ matchCount: 0, builtAt: 0, wrote: "false" });
    const value = hb.readComposerHeartbeat();
    assert.equal(value.mode, "composer");
    assert.equal(value.matchCount, 0);
    assert.equal(value.builtAt, 0);
    assert.equal(value.wrote, true);
    assert.equal(fs.readFileSync(hb.HEARTBEAT_PATH, "utf8"), matcher);
  });

  it("reads JSON values as stored, including non-object values", () => {
    for (const value of [null, false, 0, "text", [1], { extra: { a: 1 } }]) {
      for (const [file, read] of [[hb.HEARTBEAT_PATH, hb.readMatcherHeartbeat], [hb.COMPOSER_HEARTBEAT_PATH, hb.readComposerHeartbeat]]) {
        fs.writeFileSync(file, JSON.stringify(value));
        assert.deepEqual(read(), value);
      }
    }
  });

  it("returns null for missing, malformed or unreadable files", () => {
    for (const [file, read] of [[hb.HEARTBEAT_PATH, hb.readMatcherHeartbeat], [hb.COMPOSER_HEARTBEAT_PATH, hb.readComposerHeartbeat]]) {
      assert.equal(read(), null);
      fs.writeFileSync(file, "{broken");
      assert.equal(read(), null);
    }
    vi.spyOn(fs, "readFileSync").mockImplementation(() => { throw Error("read fixture"); });
    assert.equal(hb.readMatcherHeartbeat(), null);
    assert.equal(hb.readComposerHeartbeat(), null);
  });

  it("uses a strict greater-than stale boundary and accepts future times", () => {
    const value = { lastRun: 1000, intervalMs: 20 };
    assert.equal(hb.STALE_FACTOR, 2.5);
    assert.equal(hb.isMatcherRunning(value, 1050), true);
    assert.equal(hb.isMatcherRunning(value, 1051), false);
    assert.equal(hb.isMatcherRunning(value, 999), true);
    assert.equal(hb.isMatcherRunning({ lastRun: 0 }, 0), false);
    assert.equal(hb.isMatcherRunning(null), false);
    assert.equal(hb.isMatcherRunning({ lastRun: 1000, intervalMs: 0 }, 76000), true);
  });

  it("returns the same supplied heartbeat object and ignores panel PID", () => {
    const value = Object.freeze({ lastRun: 1000, extra: { keep: true } });
    assert.equal(hb.sanitizeMatcherHeartbeat(value, -1), value);
    assert.equal(hb.sanitizeComposerHeartbeat(value), value);
    assert.equal(hb.sanitizeMatcherHeartbeat(false), null);
    assert.equal(hb.sanitizeComposerHeartbeat(null), null);
    assert.equal(hb.isPanelProcessHeartbeat(), false);
  });

  it("composer sanitizer defaults to reading its own file", () => {
    hb.writeComposerHeartbeat({ pid: 0, matchCount: 3 });
    assert.deepEqual(hb.sanitizeComposerHeartbeat(), hb.readComposerHeartbeat());
    assert.equal(hb.sanitizeComposerHeartbeat(null), null);
    assert.equal(fs.existsSync(hb.COMPOSER_HEARTBEAT_PATH), true);
  });

  it("rejects nonpositive PIDs before probing the operating system", () => {
    for (const pid of [undefined, null, 0, -1, NaN]) assert.equal(hb.isPidAlive(pid), false);
  });

  it("clears only the selected file and tolerates unlink failures", () => {
    hb.writeMatcherHeartbeat({});
    hb.writeComposerHeartbeat({});
    hb.clearMatcherHeartbeat();
    assert.equal(fs.existsSync(hb.HEARTBEAT_PATH), false);
    assert.equal(fs.existsSync(hb.COMPOSER_HEARTBEAT_PATH), true);
    vi.spyOn(fs, "unlinkSync").mockImplementation(() => { throw Error("unlink fixture"); });
    assert.doesNotThrow(() => hb.clearComposerHeartbeat());
    assert.equal(fs.existsSync(hb.COMPOSER_HEARTBEAT_PATH), true);
  });

  it("propagates write and serialization failures", () => {
    const cycle = {}; cycle.self = cycle;
    assert.throws(() => hb.writeMatcherHeartbeat({ builtAt: cycle }), TypeError);
    assert.throws(() => hb.writeComposerHeartbeat({ builtAt: cycle }), TypeError);
    vi.spyOn(fs, "writeFileSync").mockImplementation(() => { throw Error("write fixture"); });
    assert.throws(() => hb.writeMatcherHeartbeat({}), /write fixture/);
    assert.throws(() => hb.writeComposerHeartbeat({}), /write fixture/);
  });
});
