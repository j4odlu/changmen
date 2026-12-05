import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as ports from "@changmen/matcher/runtime_ports.js";
import * as auth from "./auth.js";
import { installBackendMatcherRuntime } from "./runtime.ts";

const h = vi.hoisted(() => ({ load: vi.fn(), remove: vi.fn(), resolve: vi.fn(), access: vi.fn(), csrf: vi.fn() }));
vi.mock("../db/store.js", () => ({ loadClientMatchesFromDb: h.load, removeClientMatchFromMemory: h.remove }));
vi.mock("./auth.js", () => ({ resolveMatcherUser: h.resolve, canAccessMatcherUi: h.access, validSessionCsrf: h.csrf }));
beforeEach(() => { vi.resetAllMocks(); ports.configureMatcherRuntime({}); });
afterEach(() => { ports.configureMatcherRuntime({}); });

function host() {
  const store = {
    getCollectorFullSnapshot: vi.fn(function () { return { kind: "full", receiver: this }; }),
    getCollectorHotSnapshot: vi.fn(function () { return { kind: "hot", receiver: this }; }),
    patchCollectorMatchClientIds: vi.fn(function (rows) { return { rows, receiver: this }; }),
    getUserByToken: vi.fn(function (token) { return { token, receiver: this }; }),
  };
  return store;
}

describe("backend matcher host composition", () => {
  it("defers collector reads and preserves receiver, references and patch results", () => {
    const store = host(), rows = [{ id: 7 }];
    installBackendMatcherRuntime(store);
    expect(store.getCollectorFullSnapshot).not.toHaveBeenCalled();
    expect(h.load).not.toHaveBeenCalled();
    expect(h.resolve).not.toHaveBeenCalled();
    expect(ports.collectorRuntime.getCollectorFullSnapshot()).toEqual({ kind: "full", receiver: store });
    expect(ports.collectorRuntime.getCollectorHotSnapshot()).toEqual({ kind: "hot", receiver: store });
    const patched = ports.collectorRuntime.patchCollectorMatchClientIds(rows);
    expect(patched.rows).toBe(rows);
    expect(patched.receiver).toBe(store);
  });

  it("looks up host methods at call time and retains promise identity", () => {
    const store = host(), promise = Promise.resolve({ hot: true });
    installBackendMatcherRuntime(store);
    store.getCollectorHotSnapshot = vi.fn(() => promise);
    expect(ports.collectorRuntime.getCollectorHotSnapshot()).toBe(promise);
    expect(store.getCollectorHotSnapshot).toHaveBeenCalledOnce();
  });

  it("keeps committed publication pending until the DB read finishes", async () => {
    let release;
    const deferred = new Promise(resolve => { release = resolve; });
    h.load.mockReturnValue(deferred);
    installBackendMatcherRuntime(host());
    let settled = false;
    const pending = ports.publishCommittedClientMatches().then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(h.load).toHaveBeenCalledExactlyOnceWith();
    release([{ id: 7 }]);
    await pending;
    expect(settled).toBe(true);
    ports.removeClientMatchFromMemory(7);
    expect(h.remove).toHaveBeenCalledExactlyOnceWith(7);
  });

  it("passes auth exports, request and dependencies without replacing unified decisions", () => {
    const store = host(), req = { headers: { cookie: "synthetic" } }, dependencies = { marker: true };
    const resolution = Promise.resolve({ user: { id: "synthetic" }, session: { id: "session" } });
    h.resolve.mockReturnValue(resolution);
    installBackendMatcherRuntime(store);
    const port = ports.matcherAuthPort();
    expect(port.canAccessMatcherUi).toBe(auth.canAccessMatcherUi);
    expect(port.validSessionCsrf).toBe(auth.validSessionCsrf);
    expect(port.resolveMatcherUser(req, dependencies)).toBe(resolution);
    expect(h.resolve.mock.calls[0][0]).toBe(req);
    expect(h.resolve.mock.calls[0][1]).toBe(dependencies);
    const token = { opaque: true }, tokenResult = h.resolve.mock.calls[0][2].getUserByToken(token);
    expect(tokenResult.token).toBe(token);
    expect(tokenResult.receiver).toBe(store);
  });

  it("preserves failures at their original callback boundaries", async () => {
    const store = host(), error = new Error("scripted failure");
    store.getCollectorFullSnapshot.mockImplementation(() => { throw error; });
    h.load.mockRejectedValue(error);
    h.remove.mockImplementation(() => { throw error; });
    h.resolve.mockImplementation(() => { throw error; });
    installBackendMatcherRuntime(store);
    expect(() => ports.collectorRuntime.getCollectorFullSnapshot()).toThrow(error);
    await expect(ports.publishCommittedClientMatches()).rejects.toBe(error);
    expect(() => ports.removeClientMatchFromMemory(7)).toThrow(error);
    expect(() => ports.matcherAuthPort().resolveMatcherUser({})).toThrow(error);
  });

  it("replaces current ports on reinstall while held auth callbacks retain their host", () => {
    const first = host(), second = host();
    h.resolve.mockImplementation((req, _dependencies, host) => host.getUserByToken(req.token));
    installBackendMatcherRuntime(first);
    const firstAuth = ports.matcherAuthPort();
    installBackendMatcherRuntime(second);
    expect(ports.collectorRuntime.getCollectorFullSnapshot().receiver).toBe(second);
    expect(ports.matcherAuthPort().resolveMatcherUser({ token: "second" }).receiver).toBe(second);
    expect(firstAuth.resolveMatcherUser({ token: "first" }).receiver).toBe(first);
  });

  it("does not eagerly access an absent host", () => {
    expect(() => installBackendMatcherRuntime(null)).not.toThrow();
    expect(() => ports.collectorRuntime.getCollectorFullSnapshot()).toThrow(TypeError);
  });
});
