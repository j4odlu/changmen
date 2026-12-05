import net from "node:net";
import { registerHooks } from "node:module";

/** Actual presentation/identity/normalization/lifecycle helpers with scripted IO and merge ports. */
export function installDashboardFixture() {
  const date = Date, snapshotUrl = new URL("../../compose/io/snapshot.ts", import.meta.url).href;
  const h = { trace: [], state: {}, gates: new Map(), marker: Error("dashboard fixture"), networkAttempts: 0, realBoundaryImports: 0, now: 1800000000000 };
  h.enter = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; } };
  h.call = (name, ...args) => { h.enter(name, ...args); const value = () => h.state[name]; return h.gates.has(name) ? h.gates.get(name).then(value) : value(); };
  h.reset = (settings = {}) => {
    h.trace = []; h.gates.clear(); h.now = 1800000000000;
    h.state = { snapshot: { clientRows: [], matchesRaw: {} }, all: [], lifecycle: [], count: 0, pm: new Map(), built: null, venues: [], maps: {}, rayIds: [], heartbeat: null, embedded: { running: false, pid: null, intervalMs: 1000 }, alive: false, managed: false, production: false, sticky: true, ...settings };
  };
  h.filter = (rows, options) => { h.enter("rayFilter", rows, options); return Object.hasOwn(h.state, "filtered") ? h.state.filtered : rows; };
  h.enrich = (...args) => { h.enter("enrich", ...args); return Object.hasOwn(h.state, "enriched") ? h.state.enriched : args[0]; };
  h.errorView = e => { const field = key => { for (let obj = e == null ? null : Object(e); obj; obj = Object.getPrototypeOf(obj)) { const d = Object.getOwnPropertyDescriptor(obj, key); if (d) return Object.hasOwn(d, "value") ? d.value : { accessor: true }; } }; return { name: field("name"), message: field("message"), primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker }; };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.drain = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
  h.reset(); globalThis.__dashboardFixture = h;
  globalThis.Date = class extends date { constructor(...args) { super(...(args.length ? args : [h.now])); } static now() { return h.now; } };
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  const functions = pairs => 'const h=globalThis.__dashboardFixture;' + pairs.map(([name, port]) => 'export const ' + name + '=(...a)=>h.call(' + JSON.stringify(port) + ',...a);').join("");
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === snapshotUrl) return next(spec, ctx);
    if (spec === "@changmen/db") return data(functions([["fetchClientMatchesAll", "all"], ["fetchClientMatchesForAlign", "lifecycle"], ["fetchClientMatchesHiddenCount", "count"], ["fetchPlatformPmSports", "pm"], ["fetchLatestClientMatchBuiltAt", "built"], ["fetchPlatformMatchesForHiddenClientMatches", "venues"], ["loadTeamMapsForMatcher", "maps"]]));
    if (spec.endsWith("/compose/io/snapshot.ts")) return next(snapshotUrl, ctx);
    if (spec.endsWith("/rds_snapshot_cache.ts")) return data(functions([["fetchMatcherRdsSnapshot", "snapshot"]]));
    if (spec.endsWith("/config.ts")) return data('const h=globalThis.__dashboardFixture;export const MATCHER_INTERVAL_MS=1000,isMatcherProduction=()=>h.call("production"),isComposerStickyOrientation=()=>h.call("sticky");');
    if (spec.endsWith("/heartbeat.ts")) return data(functions([["readMatcherHeartbeat", "heartbeat"], ["isMatcherRunning", "alive"]])+'export const STALE_FACTOR=2.5,sanitizeMatcherHeartbeat=hb=>{globalThis.__dashboardFixture.enter("sanitize",hb);return hb;};');
    if (spec.endsWith("/matcher_process.ts")) return data(functions([["getEmbeddedMatcherState", "embedded"], ["isManagedByServer", "managed"]]));
    if (spec.endsWith("/ray_prematch_result_guard.ts")) return data('const h=globalThis.__dashboardFixture;export const filterRayRiskMatches=(...a)=>h.filter(...a),readRayRiskIds=()=>h.call("rayIds");');
    if (spec.endsWith("/merge_mode.ts")) return data('export const enrichClientMatchesMergeMode=(...a)=>globalThis.__dashboardFixture.enrich(...a);');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } });
  return h;
}
