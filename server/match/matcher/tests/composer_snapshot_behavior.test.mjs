import assert from "node:assert/strict";
import { beforeEach, describe, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ state: {}, trace: [], marker: Error("snapshot fixture") }));
vi.mock("@changmen/db", () => {
  const read = async (name, ...args) => {
    fixture.trace.push([name, ...args]);
    if (fixture.state.failAt === name) throw fixture.marker;
    return fixture.state[name];
  };
  return {
    initLastWrittenIds: () => read("init"),
    isMatcherStoreReady: () => { fixture.trace.push(["ready"]); return fixture.state.ready.shift() ?? true; },
    fetchPlatformMatches: (...args) => read("matches", ...args),
    fetchPlatformBets: (...args) => read("bets", ...args),
    fetchLiveTimers: (...args) => read("timers", ...args),
    fetchClientMatchesAll: (...args) => read("lifecycle", ...args),
    fetchAllPlatformMatchBindings: () => read("bindings"),
    fetchClientMatchPlatformOverrides: () => read("overrides"),
    fetchTeamMapsRevision: () => read("revision"),
    syncCanonicalTeamNamesFromOb: () => read("sync"),
  };
});
vi.mock("@changmen/team-resolver/team_db", () => ({ loadAndCreatePlugin: async () => {
  fixture.trace.push(["plugin"]); if (fixture.state.failAt === "plugin") throw fixture.marker; return fixture.state.plugin;
} }));
vi.mock("@changmen/match-identity/teams/team_key.js", () => ({ setTeamPlugin: plugin => {
  fixture.trace.push(["install", plugin]); if (fixture.state.failAt === "install") throw fixture.marker;
} }));
vi.mock("../ops/auto_register_teams.ts", () => ({ autoRegisterTeams: async raw => {
  fixture.trace.push(["register", raw]); if (fixture.state.failAt === "register") throw fixture.marker; return fixture.state.register;
} }));
import { ensureTeamPlugin, loadSnapshot, normalizeMatchesShape, resetTeamPluginCache } from "../compose/io/snapshot.ts";

beforeEach(() => {
  vi.restoreAllMocks(); vi.spyOn(console, "warn").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {});
  fixture.trace = []; fixture.state = { ready: [], matches: { OB: [{ SourceMatchID: "s" }] }, bets: {}, timers: {}, lifecycle: { rows: [{ id: 7, ended_at: 123, pm_sport: { ended: true } }], version: "v1" }, bindings: new Map(), overrides: {}, revision: "r1", register: { scanned: 1, registered: 0 }, sync: { updated: 0 }, plugin: {} };
  resetTeamPluginCache();
});
const names = () => fixture.trace.map(call => call[0]);
describe("composer snapshot behavior preserved during TS migration", () => {
  it("reads strict inputs sequentially before one full lifecycle snapshot", async () => {
    await loadSnapshot({ registerTeams: false });
    assert.deepEqual(names(), ["init", "ready", "matches", "bets", "timers", "lifecycle", "ready", "bindings", "revision", "plugin", "install", "ready", "overrides"]);
    for (const name of ["matches", "bets", "timers"]) assert.deepEqual(fixture.trace.find(call => call[0] === name)[1], { strict: true });
    assert.deepEqual(fixture.trace.find(call => call[0] === "lifecycle")[1], { snapshot: true });
  });
  it("shares full rows across sticky and align and retains input references", async () => {
    const out = await loadSnapshot({ registerTeams: false });
    assert.equal(out.clientRows, fixture.state.lifecycle.rows); assert.equal(out.alignClientRows, out.clientRows);
    for (const [key, input] of [["matchesRaw", "matches"], ["bets", "bets"], ["timers", "timers"], ["platformOverrides", "overrides"], ["platformBindingsByClientId", "bindings"]]) assert.equal(out[key], fixture.state[input]);
    assert.equal(out.matches.OB.s, out.matchesRaw.OB[0]); assert.equal(out.clientMatchSnapshotVersion, "v1"); assert.equal(out.clientMatchSnapshotScope, "all");
  });
  it("checks input availability only after all three reads", async () => {
    fixture.state.matches = null;
    await assert.rejects(loadSnapshot({ registerTeams: false }), /matcher input snapshot unavailable/);
    assert.deepEqual(names(), ["init", "ready", "matches", "bets", "timers"]);
  });
  it("aborts on missing full lifecycle rows instead of continuing with identity-only data", async () => {
    fixture.state.lifecycle = null; await assert.rejects(loadSnapshot(), /lifecycle snapshot unavailable/); assert.equal(names().includes("bindings"), false);
  });
  it("retains the original DB failure and stops subsequent reads", async () => {
    fixture.state.failAt = "bets"; await assert.rejects(loadSnapshot(), value => value === fixture.marker); assert.equal(names().includes("timers"), false);
  });
  it("rechecks readiness independently at every existing gate", async () => {
    fixture.state.ready = [false, true, false, true]; const out = await loadSnapshot();
    assert.deepEqual(out.matchesRaw, {}); assert.deepEqual(out.clientRows, []); assert.notEqual(out.alignClientRows, out.clientRows); assert.equal(out.clientMatchSnapshotVersion, null);
    assert.deepEqual(names(), ["init", "ready", "ready", "bindings", "ready", "revision", "plugin", "install", "ready", "overrides"]);
  });
  it("loads the plugin even when all store gates are closed", async () => {
    fixture.state.ready = [false, false, false, false]; const out = await loadSnapshot(); assert.equal(names().includes("plugin"), true); assert.equal(out.platformBindingsByClientId, null); assert.deepEqual(out.platformOverrides, {});
  });
  it("fills all three client aliases only on the first matching array row", async () => {
    fixture.state.matches.OB.push({ SourceMatchID: "s" }); fixture.state.bindings = new Map([["07", [{ platform: "OB", source_match_id: "s" }]]]);
    await loadSnapshot({ registerTeams: false }); const [first, second] = fixture.state.matches.OB;
    assert.deepEqual([first.ClientMatchId, first.client_match_id, first.match_id], [7, 7, 7]); assert.equal(second.ClientMatchId, undefined);
  });
  it("uses binding aliases and nullish source precedence while skipping empty IDs", async () => {
    fixture.state.matches = { OB: [{ SourceMatchID: 0 }, { SourceMatchID: "s" }], RAY: { r: { SourceMatchID: "r" } } };
    fixture.state.bindings = new Map([[8, [{ platform: "", Platform: "OB", source_match_id: 0, SourceMatchID: "s" }, { platform: "OB", source_match_id: "", SourceMatchID: "s" }, { platform: "RAY", source_match_id: "r" }]]]);
    await loadSnapshot({ registerTeams: false }); assert.equal(fixture.state.matches.OB[0].match_id, 8); assert.equal(fixture.state.matches.OB[1].match_id, undefined); assert.equal(fixture.state.matches.RAY.r.match_id, undefined);
  });
  it("performs client ID coercion separately for each alias", async () => {
    let calls = 0; fixture.state.bindings = new Map([[{ valueOf() { return ++calls; } }, [{ platform: "OB", source_match_id: "s" }]]]);
    await loadSnapshot({ registerTeams: false }); const row = fixture.state.matches.OB[0]; assert.deepEqual([row.ClientMatchId, row.client_match_id, row.match_id], [1, 2, 3]);
  });
  it("retains partial alias writes when a later assignment fails", async () => {
    const row = fixture.state.matches.OB[0]; Object.defineProperty(row, "client_match_id", { value: 99, writable: false }); fixture.state.bindings = new Map([[8, [{ platform: "OB", source_match_id: "s" }]]]);
    await assert.rejects(loadSnapshot({ registerTeams: false }), TypeError); assert.equal(row.ClientMatchId, 8); assert.equal(row.client_match_id, 99); assert.equal(row.match_id, undefined);
  });
  it("still rejects a null row encountered by binding lookup", async () => {
    fixture.state.matches.OB.unshift(null); fixture.state.bindings = new Map([[8, [{ platform: "OB", source_match_id: "s" }]]]); await assert.rejects(loadSnapshot({ registerTeams: false }), TypeError);
  });
  it("normalizes zero, false and empty IDs and lets the last duplicate win", () => {
    const rows = [{ SourceMatchID: 0 }, { SourceMatchID: false }, { SourceMatchID: "" }, { SourceMatchID: "s", v: 1 }, { SourceMatchID: "s", v: 2 }, {}, null];
    const out = normalizeMatchesShape({ OB: rows }); for (const [key, i] of [["0", 0], ["false", 1], ["", 2], ["s", 4]]) assert.equal(out.OB[key], rows[i]); assert.equal(Object.keys(out.OB).length, 4);
  });
  it("keeps object buckets by reference and ignores primitive buckets", () => {
    const bucket = { s: { SourceMatchID: "s" } }, out = normalizeMatchesShape({ OB: bucket, bad: "text", n: 7, nil: null }); assert.equal(out.OB, bucket); assert.deepEqual(Object.keys(out), ["OB"]);
  });
  it("runs registration after binding enrichment and name sync after registration", async () => {
    fixture.state.bindings = new Map([[8, [{ platform: "OB", source_match_id: "s" }]]]); const out = await loadSnapshot();
    assert(names().indexOf("register") > names().indexOf("bindings")); assert(names().indexOf("sync") > names().indexOf("register")); assert.equal(out.teamReg, fixture.state.register); assert.equal(out.nameSync, fixture.state.sync); assert.equal(fixture.trace.find(call => call[0] === "register")[1].OB[0].match_id, 8);
  });
  it("still syncs names and installs a plugin after registration failure", async () => {
    fixture.state.failAt = "register"; const out = await loadSnapshot(); assert.equal(out.teamReg, null); assert.equal(out.nameSync, fixture.state.sync); assert.equal(names().includes("install"), true);
  });
  it("still installs a plugin after name sync failure", async () => {
    fixture.state.failAt = "sync"; const out = await loadSnapshot(); assert.equal(out.nameSync, null); assert.equal(names().includes("install"), true);
  });
  it("reuses same or unavailable revisions and reloads changed revisions", async () => {
    await ensureTeamPlugin(); await ensureTeamPlugin(); fixture.state.revision = null; await ensureTeamPlugin(); fixture.state.revision = "r2"; await ensureTeamPlugin(); assert.equal(names().filter(name => name === "plugin").length, 2);
  });
  it("uses the cached plugin after revision lookup failure", async () => {
    await ensureTeamPlugin(); fixture.state.failAt = "revision"; await ensureTeamPlugin(); assert.equal(names().filter(name => name === "plugin").length, 1);
  });
  it("retains the failed cache for missing revisions until an explicit reset", async () => {
    fixture.state.revision = null; fixture.state.failAt = "plugin"; await ensureTeamPlugin(); fixture.state.failAt = null; await ensureTeamPlugin(); assert.equal(names().filter(name => name === "plugin").length, 1); resetTeamPluginCache(); await ensureTeamPlugin(); assert.equal(names().filter(name => name === "plugin").length, 2);
  });
  it("shares an in-flight plugin load for concurrent calls with one revision", async () => {
    await Promise.all([ensureTeamPlugin(), ensureTeamPlugin(), ensureTeamPlugin()]); assert.equal(names().filter(name => name === "plugin").length, 1);
  });
  it("invalidates cached plugins only for positive registration or name updates", async () => {
    for (const [registered, updated, expected] of [[0, 0, 1], [-1, 0, 1], [1, 0, 2], [0, 1, 2]]) {
      resetTeamPluginCache(); fixture.trace = []; fixture.state.register.registered = registered; fixture.state.sync.updated = updated; await ensureTeamPlugin(); await loadSnapshot(); assert.equal(names().filter(name => name === "plugin").length, expected);
    }
  });
  it("retains loaded registration metadata when overrides fail last", async () => {
    fixture.state.failAt = "overrides"; await assert.rejects(loadSnapshot(), value => value === fixture.marker); assert.equal(names().at(-1), "overrides"); assert.equal(names().includes("install"), true);
  });
});
