import net from "node:net";
import { registerHooks } from "node:module";

export const manualLinkDbPorts = ["nextManualGbTeamId", "updateCanonicalTeamById", "fetchCanonicalTeamExact", "findCanonicalTeamByNormalizedName", "insertCanonicalTeam", "getClientMatchIdAdapter", "fetchPlatformMatchRow", "fetchClientMatchRow", "fetchPlatformMatchesHomeAway", "setPlatformMatchId", "patchClientMatchMatchs", "setClientMatchPlatformSideOverride", "upsertTeamPlatformMaps", "fetchTeamPlatformMap", "countTeamMapsForGbId", "reassignGbTeamId"];
export function createManualLinkState() {
  const h = { trace: [], effects: [], state: {}, counts: {}, queues: {}, gates: new Map(), marker: Error("manual link fixture"), networkAttempts: 0, realBoundaryImports: 0 };
  h.reset = (settings = {}) => {
    h.trace = []; h.effects = []; h.counts = {}; h.queues = {}; h.gates.clear();
    h.state = { pms: {}, cm: { id: 7, title: "Alpha vs Beta", game_id: "1", matchs: { Polymarket: "p" }, bets: [] }, allPm: [], teamMap: { gb_team_id: 1001 }, nextId: 100000, exact: null, normalized: null, inserted: { id: 1, gb_team_id: 100000 }, updated: { id: 1, gb_team_id: 100000 }, reassigned: 4, count: 4, merge: { matchCount: 2 }, existingMatchId: null, insertedMatchId: 77, ...settings };
  };
  h.enter = (name, args) => {
    h.trace.push([name, ...args]); const count = h.counts[name] = (h.counts[name] || 0) + 1;
    if (h.state.failAt === name && count === (h.state.failNth || 1)) throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker;
  };
  h.call = (name, ...args) => {
    h.enter(name, args);
    const run = () => {
      if (h.queues[name]?.length) { const value = h.queues[name].shift(); if (value && value.throw) throw value.error; return value; }
      switch (name) {
        case "fetchPlatformMatchRow": return Object.hasOwn(h.state.pms, args[0] + ":" + args[1]) ? h.state.pms[args[0] + ":" + args[1]] : { platform: args[0], source_match_id: args[1], source_game_id: "lol", home: "Alpha", away: "Beta", home_id: "h", away_id: "a" };
        case "fetchClientMatchRow": return h.state.cm;
        case "fetchPlatformMatchesHomeAway": return h.state.allPm;
        case "fetchTeamPlatformMap": return Object.hasOwn(h.state, "teamMaps") ? h.state.teamMaps[args[0] + ":" + args[1]] : h.state.teamMap;
        case "nextManualGbTeamId": return h.state.nextId;
        case "fetchCanonicalTeamExact": return h.state.exact;
        case "findCanonicalTeamByNormalizedName": return h.state.normalized;
        case "insertCanonicalTeam": h.effects.push([name, ...args]); return h.state.inserted;
        case "updateCanonicalTeamById": h.effects.push([name, ...args]); return h.state.updated;
        case "countTeamMapsForGbId": return h.state.count;
        case "reassignGbTeamId": h.effects.push([name, ...args]); return h.state.reassigned;
        case "getClientMatchIdAdapter": return h.adapter;
        case "findClientMatchIdByMergeKey": return h.state.existingMatchId;
        case "insertClientMatchStub": h.effects.push([name, ...args]); return h.state.insertedMatchId;
        case "patchClientMatchMatchs": h.effects.push([name, ...args]); return Object.hasOwn(h.state, "patched") ? h.state.patched : { matchs: { ...h.state.cm?.matchs, ...args[1] } };
        case "setClientMatchPlatformSideOverride": h.effects.push([name, ...args]); return { mode: args[2] };
        case "setPlatformMatchId": case "upsertTeamPlatformMaps": case "patchCollectorMatchClientIds": case "invalidateTeamPlugin": case "resetMatcherUiTeamPlugin": case "invalidateMatcherRdsSnapshot": h.effects.push([name, ...args]); return undefined;
        case "matchMergeOnce": h.effects.push([name, ...args]); return h.state.merge;
        case "ensureTeamPlugin": return undefined;
        default: throw Error("Unexpected port " + name);
      }
    };
    return h.gates.has(name) ? h.gates.get(name).then(run) : run();
  };
  h.adapter = { findClientMatchIdByMergeKey: (...a) => h.call("findClientMatchIdByMergeKey", ...a), insertClientMatchStub: (...a) => h.call("insertClientMatchStub", ...a), fetchClientMatchIndex: async () => [] };
  h.errorView = error => { const field = key => { for (let obj = error == null ? null : Object(error); obj; obj = Object.getPrototypeOf(obj)) { const d = Object.getOwnPropertyDescriptor(obj, key); if (d) return Object.hasOwn(d, "value") ? d.value : { accessor: true }; } }; return { name: field("name"), message: field("message"), code: field("code"), primitive: typeof error === "object" ? undefined : error, sameFixtureError: error === h.marker }; };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.drain = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  h.reset(); return h;
}

/** Real identity/catalog/PB helpers with scripted DB, merge, cache and host ports. */
export function installManualLinkFixture() {
  const h = createManualLinkState(); globalThis.__manualLinkFixture = h;
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  const functions = names => 'const h=globalThis.__manualLinkFixture;' + names.map(name => 'export const ' + name + '=(...a)=>h.call(' + JSON.stringify(name) + ',...a);').join("");
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === "@changmen/db") return data(functions(manualLinkDbPorts));
    if (spec.endsWith("/runtime_ports.ts")) return data('export const collectorRuntime={patchCollectorMatchClientIds:(...a)=>globalThis.__manualLinkFixture.call("patchCollectorMatchClientIds",...a)};');
    if (spec.endsWith("/match_merge_once.ts")) return data(functions(["ensureTeamPlugin", "invalidateTeamPlugin", "matchMergeOnce"]));
    if (spec.endsWith("/rds_snapshot_cache.ts")) return data(functions(["invalidateMatcherRdsSnapshot"]));
    if (spec.endsWith("/merge_mode.ts")) return data(functions(["resetMatcherUiTeamPlugin"]));
    if (spec.endsWith("/lib/env.ts")) return data('export {};');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } }); return h;
}
