import net from "node:net";
import { registerHooks } from "node:module";

/** Script business ports while retaining actual route handlers and request/response identities. */
export function installApiRoutesFixture() {
  const h = { trace: [], state: {}, handlers: new Map(), gates: new Map(), marker: Error("API routes fixture"), networkAttempts: 0, realBoundaryImports: 0 };
  const view = value => value instanceof Error ? { name: value.name, message: value.message, sameFixtureError: value === h.marker } : value;
  h.enter = (name, ...args) => { h.trace.push([name, ...args.map(view)]); if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; } };
  h.call = (name, ...args) => { h.enter(name, ...args); const result = () => Object.hasOwn(h.state.results, name) ? h.state.results[name] : h.state.defaultResult; return h.gates.has(name) ? h.gates.get(name).then(result) : result(); };
  h.reset = (settings = {}) => {
    h.trace = []; h.handlers.clear(); h.gates.clear(); h.state = { production: false, headersSent: false, defaultResult: { ok: true, summary: "fixture" }, results: { merge: { matchCount: 7, teamReg: { registered: 2 }, alignStats: { alignedById: 1, alignedByName: 3 }, matchIdBackfill: { updated: 4 } }, debugRows: [], dashboard: { keep: true }, summary: { fixture: true }, start: { ok: true, pid: 4242 }, stop: { ok: true, stopped: true, pid: 4242 } }, ...settings };
  };
  h.registrationApp = () => Object.fromEntries(["get", "post", "delete"].map(method => [method, (path, handler) => { h.enter("register:" + method, path, handler); h.handlers.set(method.toUpperCase() + " " + path, handler); }]));
  h.response = () => { const res = { code: 200, payload: undefined }; res.status = code => { h.enter("status", code); res.code = code; return res; }; res.json = payload => { h.enter("json", payload); res.payload = payload; return res; }; return res; };
  h.request = (settings = {}) => ({ query: { platform: "OB", sourceMatchId: "o", clientMatchId: "42", targetPlatform: "RAY", targetMatchId: "r", platformA: "OB", platformB: "RAY", platformIdA: "h", platformIdB: "a", platformNameA: "Alpha", platformNameB: "Beta", gameCode: "cs2", sourceClientMatchId: "1", targetClientMatchId: "2", startFrom: "100", startTo: "200" }, params: { id: "42" }, body: { platform: "OB", sourceMatchId: "o", clientMatchId: "42", targetPlatform: "RAY", targetMatchId: "r", reversed: true, a: { keep: "a" }, b: { keep: "b" }, sourceClientMatchId: "1", targetClientMatchId: "2" }, ...settings });
  h.errorView = e => { const field = key => { for (let obj = e == null ? null : Object(e); obj; obj = Object.getPrototypeOf(obj)) { const d = Object.getOwnPropertyDescriptor(obj, key); if (d) return Object.hasOwn(d, "value") ? d.value : { accessor: true }; } }; return { name: field("name"), message: field("message"), primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker }; };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.drain = async () => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
  h.reset(); globalThis.__apiRoutesFixture = h;
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  console.error = (...args) => h.enter("console:error", ...args);
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  const functions = pairs => 'const h=globalThis.__apiRoutesFixture;' + pairs.map(([name, port]) => 'export const ' + name + '=(...a)=>h.call(' + JSON.stringify(port) + ',...a);').join("");
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === "@changmen/db") return data(functions([["fetchPlatformMatchesDebugRows", "debugRows"], ["isMatcherStoreReady", "ready"]]));
    if ((spec.endsWith("/link/index.js") || spec.endsWith("/link/index.ts"))) return data(functions([["linkPlatformTeams", "linkTeam"], ["linkPlatformToClientMatch", "linkMatch"], ["linkPlatformToPlatform", "linkPlatform"], ["previewLinkAlignment", "previewLink"], ["previewLinkPlatformAlignment", "previewPlatform"], ["previewLinkPlatformTeams", "previewTeam"], ["registerTeamPlatformMap", "registerTeam"], ["setClientMatchPlatformSideOverride", "reverse"]]));
    if (spec.endsWith("/delete_client_match.ts")) return data(functions([["clientMatchToHistory", "delete"]]));
    if (spec.endsWith("/merge_client_matches.ts")) return data(functions([["mergeClientMatches", "mergeClient"], ["previewMergeClientMatches", "previewMerge"]]));
    if (spec.endsWith("/restore_client_match.ts")) return data(functions([["restoreClientMatch", "restore"]]));
    if (spec.endsWith("/rds_snapshot_cache.ts")) return data(functions([["invalidateMatcherRdsSnapshot", "invalidate"]]));
    if (spec.endsWith("/match_merge_once.ts")) return data(functions([["matchMergeOnce", "merge"]]));
    if (spec.endsWith("/config.ts")) return data('const h=globalThis.__apiRoutesFixture;export const isMatcherProduction=()=>{h.enter("production");return h.state.production;},isMatcherSkipAuthEnabled=()=>false;');
    if (spec.endsWith("/matcher_api_log.ts")) return data(functions([["logMatcherApiOk", "logOk"], ["logMatcherApiErr", "logErr"], ["logMatcherApiWarn", "logWarn"]]));
    if ((spec.endsWith("/matcher_data.js") || spec.endsWith("/matcher_data.ts"))) return data(functions([["fetchMatcherDashboard", "dashboard"], ["fetchMatcherHiddenClientMatches", "hidden"], ["getMatcherStatus", "statusRead"], ["summarizeMatcherDashboard", "summary"]]));
    if (spec.endsWith("/matcher_process.ts")) return data(functions([["startMatcherProcess", "start"], ["stopMatcherProcess", "stop"]]));
    if (spec.endsWith("/env.ts")) return data("export {};");
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } });
  return h;
}
