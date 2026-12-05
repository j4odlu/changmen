import assert from "node:assert/strict";
import { afterEach, describe, it } from "vitest";
import * as runtime from "../runtime_ports.ts";
afterEach(() => { runtime.configureMatcherRuntime(); runtime.setEmbeddedMatcher(false); });

describe("host runtime ports behavior preserved during TS migration", () => {
  it("absent callbacks return undefined and absent auth throws the existing error", async () => {
    runtime.configureMatcherRuntime();
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), undefined);
    assert.equal(runtime.collectorRuntime.getCollectorHotSnapshot(), undefined);
    assert.equal(runtime.collectorRuntime.patchCollectorMatchClientIds([]), undefined);
    assert.equal(runtime.removeClientMatchFromMemory(7), undefined);
    assert.equal(await runtime.publishCommittedClientMatches(), undefined);
    assert.throws(() => runtime.matcherAuthPort(), { message: "Matcher host authentication is not configured" });
  });
  it("embedded mode uses truthiness and is independent of reconfiguration", () => {
    for (const value of [null, false, 0, "", NaN, true, 1, "false", {}, []]) {
      runtime.setEmbeddedMatcher(value); assert.equal(runtime.isEmbeddedMatcher(), !!value);
      runtime.configureMatcherRuntime(); assert.equal(runtime.isEmbeddedMatcher(), !!value);
    }
    runtime.setEmbeddedMatcher(); assert.equal(runtime.isEmbeddedMatcher(), true);
  });
  it("replaces capabilities rather than merging and keeps the exported collector object", () => {
    const collector = runtime.collectorRuntime;
    runtime.configureMatcherRuntime({ getCollectorFullSnapshot: () => "first", auth: {} });
    runtime.configureMatcherRuntime({ getCollectorHotSnapshot: () => "second" });
    assert.equal(runtime.collectorRuntime, collector);
    assert.equal(collector.getCollectorFullSnapshot(), undefined);
    assert.equal(collector.getCollectorHotSnapshot(), "second");
    assert.throws(() => runtime.matcherAuthPort());
  });
  it("takes a shallow configuration copy while retaining nested auth reference", () => {
    const auth = { revision: 1 }, host = { auth, getCollectorFullSnapshot: () => "old" };
    runtime.configureMatcherRuntime(host);
    host.getCollectorFullSnapshot = () => "new"; host.auth = {};
    auth.revision = 2;
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), "old");
    assert.equal(runtime.matcherAuthPort(), auth); assert.equal(runtime.matcherAuthPort().revision, 2);
  });
  it("materializes own enumerable getters eagerly, ignoring prototype and hidden properties", () => {
    const reads = [], host = Object.create({ getCollectorHotSnapshot: () => "prototype" });
    Object.defineProperty(host, "getCollectorFullSnapshot", { enumerable: true, get() { reads.push("getter"); return () => "full"; } });
    Object.defineProperty(host, "auth", { value: {}, enumerable: false });
    runtime.configureMatcherRuntime(host);
    assert.deepEqual(reads, ["getter"]);
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), "full");
    assert.equal(runtime.collectorRuntime.getCollectorHotSnapshot(), undefined);
    assert.throws(() => runtime.matcherAuthPort());
  });
  it("keeps the previous capabilities when a new configuration getter throws", () => {
    runtime.configureMatcherRuntime({ auth: "old" });
    const next = { get auth() { throw Error("getter fixture"); } };
    assert.throws(() => runtime.configureMatcherRuntime(next), /getter fixture/);
    assert.equal(runtime.matcherAuthPort(), "old");
  });
  it("binds callback this to the copied ports object including symbol properties", () => {
    const symbol = Symbol("metadata"); let receiver;
    const host = { auth: { tag: "auth" }, [symbol]: 7, getCollectorFullSnapshot() { receiver = this; return this[symbol]; } };
    runtime.configureMatcherRuntime(host);
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), 7);
    assert.notEqual(receiver, host); assert.equal(receiver.auth, host.auth); assert.equal(receiver[symbol], 7);
  });
  it("passes the original patch array and returns the callback result unchanged", () => {
    const rows = [{ ID: 7 }], output = { tag: 1 }; let captured;
    runtime.configureMatcherRuntime({ patchCollectorMatchClientIds(value) { captured = value; return output; } });
    assert.equal(runtime.collectorRuntime.patchCollectorMatchClientIds(rows), output);
    assert.equal(captured, rows);
  });
  it("does not await collector snapshots", () => {
    const value = Promise.resolve({ snapshot: true });
    runtime.configureMatcherRuntime({ getCollectorFullSnapshot: () => value, getCollectorHotSnapshot: () => value });
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), value);
    assert.equal(runtime.collectorRuntime.getCollectorHotSnapshot(), value);
  });
  it("awaits publication thenables while discarding their resolved result", async () => {
    const trace = [];
    runtime.configureMatcherRuntime({ clientMatchesCommitted: () => ({ then(resolve) { trace.push("then"); resolve(7); } }) });
    const pending = runtime.publishCommittedClientMatches();
    assert.deepEqual(trace, []);
    assert.equal(await pending, undefined); assert.deepEqual(trace, ["then"]);
  });
  it("publication keeps synchronous and asynchronous error identity", async () => {
    const failure = Error("publish fixture");
    runtime.configureMatcherRuntime({ clientMatchesCommitted() { throw failure; } });
    await assert.rejects(runtime.publishCommittedClientMatches(), error => error === failure);
    runtime.configureMatcherRuntime({ clientMatchesCommitted: () => Promise.reject(failure) });
    await assert.rejects(runtime.publishCommittedClientMatches(), error => error === failure);
  });
  it("memory removal does not await or return the callback result", () => {
    let reads = 0, received;
    runtime.configureMatcherRuntime({ removeClientMatch(id) { received = id; return { get then() { reads++; throw Error("must not await"); } }; } });
    assert.equal(runtime.removeClientMatchFromMemory(7), undefined);
    assert.equal(received, 7); assert.equal(reads, 0);
  });
  it("null callbacks are absent while non-callable values retain TypeError behavior", async () => {
    runtime.configureMatcherRuntime({ getCollectorFullSnapshot: null, clientMatchesCommitted: null });
    assert.equal(runtime.collectorRuntime.getCollectorFullSnapshot(), undefined);
    assert.equal(await runtime.publishCommittedClientMatches(), undefined);
    runtime.configureMatcherRuntime({ getCollectorFullSnapshot: 7, clientMatchesCommitted: 7, removeClientMatch: 7 });
    assert.throws(() => runtime.collectorRuntime.getCollectorFullSnapshot(), TypeError);
    assert.throws(() => runtime.removeClientMatchFromMemory(7), TypeError);
    await assert.rejects(runtime.publishCommittedClientMatches(), TypeError);
  });
  it("auth returns the exact truthy injected value and rejects falsy values", () => {
    for (const auth of [undefined, null, false, 0, "", NaN]) { runtime.configureMatcherRuntime({ auth }); assert.throws(() => runtime.matcherAuthPort()); }
    for (const auth of [{}, [], "auth", 7]) { runtime.configureMatcherRuntime({ auth }); assert.equal(runtime.matcherAuthPort(), auth); }
  });
  it("preserves the two auth property reads when a callback installs an accessor", () => {
    let reads = 0;
    runtime.configureMatcherRuntime({ getCollectorFullSnapshot() { Object.defineProperty(this, "auth", { get() { return ++reads === 1 ? "first" : "second"; } }); } });
    runtime.collectorRuntime.getCollectorFullSnapshot();
    assert.equal(runtime.matcherAuthPort(), "second"); assert.equal(reads, 2);
  });
  it("in-flight publication retains the old callback while later calls use new capabilities", async () => {
    let release; const calls = [], gate = new Promise(resolve => { release = resolve; });
    runtime.configureMatcherRuntime({ clientMatchesCommitted: () => { calls.push("old"); return gate; } });
    const first = runtime.publishCommittedClientMatches();
    runtime.configureMatcherRuntime({ clientMatchesCommitted: () => { calls.push("new"); } });
    await runtime.publishCommittedClientMatches(); release(); await first;
    assert.deepEqual(calls, ["old", "new"]);
  });
});
