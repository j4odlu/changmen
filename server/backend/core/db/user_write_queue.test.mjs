import { describe, expect, it } from "vitest";
import { createUserWriteQueue } from "./user_write_queue.ts";

const gate = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const turn = () => new Promise(resolve => setImmediate(resolve));

describe("user write queue behavior", () => {
  it("runs one user's read/commit/publish in order and preserves result references", async () => {
    const run = createUserWriteQueue(), held = gate(), trace = [], value = { committed: true };
    const first = run("owner", async () => { trace.push("read"); await held.promise; trace.push("commit", "publish"); return value; });
    const second = run("owner", () => { trace.push("next-read"); return value; });
    expect(trace).toEqual([]);
    try { await turn(); expect(trace).toEqual(["read"]); }
    finally { held.resolve(); }
    expect(await first).toBe(value);
    expect(await second).toBe(value);
    expect(trace).toEqual(["read", "commit", "publish", "next-read"]);
  });

  it("allows a different user to complete while the first user is blocked", async () => {
    const run = createUserWriteQueue(), held = gate(), trace = [];
    const first = run("one", async () => { trace.push("one"); await held.promise; trace.push("one-done"); });
    try { expect(await run("two", () => { trace.push("two"); return 2; })).toBe(2); expect(trace).toEqual(["one", "two"]); }
    finally { held.resolve(); }
    await first;
  });

  it("returns the original thrown or rejected reason and lets already queued writes recover", async () => {
    for (const asynchronous of [false, true]) {
      const run = createUserWriteQueue(), reason = { asynchronous }, trace = [];
      const failed = run("owner", () => { trace.push("failed"); if (asynchronous) return Promise.reject(reason); throw reason; });
      const observed = failed.catch(error => error);
      const recovered = run("owner", () => { trace.push("recovered"); return 7; });
      expect(await observed).toBe(reason);
      expect(await recovered).toBe(7);
      expect(trace).toEqual(["failed", "recovered"]);
      expect(await run("owner", () => 8)).toBe(8);
    }
  });

  it("retains String key aliases without merging unrelated keys", async () => {
    for (const [left, right] of [[7, "7"], [-0, "0"], [null, "null"], [undefined, "undefined"], [{ toString: () => "owner" }, "owner"], [Symbol("id"), "Symbol(id)"]]) {
      const run = createUserWriteQueue(), held = gate(), trace = [];
      const first = run(left, async () => { trace.push("first"); await held.promise; });
      const second = run(right, () => trace.push("second"));
      try { await turn(); expect(trace).toEqual(["first"]); }
      finally { held.resolve(); }
      await Promise.all([first, second]);
      expect(trace).toEqual(["first", "second"]);
    }
  });

  it("coerces the user key synchronously exactly once and preserves coercion failures", async () => {
    const run = createUserWriteQueue(), hints = [], reason = { badKey: true };
    let calls = 0;
    const key = { [Symbol.toPrimitive](hint) { hints.push(hint); return "owner"; } };
    const result = run(key, () => ++calls);
    expect(hints).toEqual(["string"]); expect(calls).toBe(0);
    expect(await result).toBe(1); expect(hints).toEqual(["string"]);
    expect(() => run({ toString() { throw reason; } }, () => ++calls)).toThrow(reason);
    expect(calls).toBe(1);
    expect(await run("owner", () => 2)).toBe(2);
  });

  it("keeps native Promise handler arguments, receiver and asynchronous invocation", async () => {
    const run = createUserWriteQueue();
    let invoked = false;
    const result = run("owner", function (value) {
      invoked = true;
      expect(this).toBeUndefined(); expect(arguments.length).toBe(1); expect(value).toBeUndefined();
      return 42;
    });
    expect(invoked).toBe(false);
    expect(result).toBeInstanceOf(Promise);
    expect(await result).toBe(42);
  });

  it("waits for thenables before the next task and propagates then getter failures", async () => {
    const run = createUserWriteQueue(), held = gate(), value = {}, trace = [];
    const thenable = { then(resolve) { expect(this).toBe(thenable); trace.push("then"); held.promise.then(() => resolve(value)); } };
    const first = run("owner", () => thenable);
    const second = run("owner", () => { trace.push("next"); return value; });
    try { await turn(); expect(trace).toEqual(["then"]); }
    finally { held.resolve(); }
    expect(await first).toBe(value); expect(await second).toBe(value);
    const reason = new Error("then getter");
    const failure = run("owner", () => ({ get then() { throw reason; } }));
    await expect(failure).rejects.toBe(reason);
    expect(await run("owner", () => value)).toBe(value);
  });

  it("does not let an older task's cleanup remove a newer blocked tail", async () => {
    const run = createUserWriteQueue(), held = gate(), trace = [];
    const first = run("owner", () => trace.push("first"));
    const second = run("owner", async () => { trace.push("second"); await held.promise; });
    await first; await turn();
    const third = run("owner", () => trace.push("third"));
    try { await turn(); expect(trace).toEqual(["first", "second"]); }
    finally { held.resolve(); }
    await Promise.all([second, third]);
    expect(trace).toEqual(["first", "second", "third"]);
  });

  it("queues reentrant writes after existing work without losing their result", async () => {
    const run = createUserWriteQueue(), trace = [];
    let nested;
    const first = run("owner", () => { trace.push("first"); nested = run("owner", () => { trace.push("nested"); return 3; }); return 1; });
    const second = run("owner", () => { trace.push("second"); return 2; });
    expect(await first).toBe(1); expect(await second).toBe(2); expect(await nested).toBe(3);
    expect(trace).toEqual(["first", "second", "nested"]);
  });

  it("keeps separate queue instances independent for the same user", async () => {
    const profile = createUserWriteQueue(), account = createUserWriteQueue(), held = gate();
    let finished = false;
    const pending = profile("owner", async () => { await held.promise; finished = true; });
    try { expect(await account("owner", () => "account")).toBe("account"); expect(finished).toBe(false); }
    finally { held.resolve(); }
    await pending;
  });

  it("preserves native pass-through behavior for untyped nonfunction handlers", async () => {
    const run = createUserWriteQueue();
    for (const handler of [undefined, null, false, 7, {}]) expect(await run("owner", handler)).toBeUndefined();
    expect(await run("owner", () => "valid")).toBe("valid");
  });
});
