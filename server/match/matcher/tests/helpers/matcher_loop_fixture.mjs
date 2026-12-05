import net from "node:net";
import { registerHooks } from "node:module";

/** Child-process-only ports: no live DB, heartbeat, environment files, sockets or real intervals. */
export function installMatcherLoopFixture() {
  const originalDate = Date, guardUrl = new URL("../../lib/write_guard.ts", import.meta.url).href;
  Object.defineProperty(process, "pid", { value: 4242 });
  const h = { trace: [], state: {}, timers: new Map(), gates: new Map(), clock: 1800000000000, seq: 0, marker: Error("loop fixture"), networkAttempts: 0, realBoundaryImports: 0 };
  const view = value => value instanceof Error ? { name: value.name, message: value.message, sameFixtureError: value === h.marker } : value;
  h.enter = (name, ...args) => {
    h.trace.push([name, ...args.map(view)]);
    if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; }
  };
  h.read = (name, ...args) => { h.enter(name, ...args); return h.gates.has(name) ? h.gates.get(name).then(() => h.state[name]) : h.state[name]; };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.reset = (settings = {}) => {
    h.trace = []; h.timers.clear(); h.gates.clear(); h.clock = 1800000000000; h.seq = 0;
    h.state = { write: false, guard: { ok: true }, prune: { platform: { deleted: 0 }, client: { ended: 0 } }, archive: { rds: null, scope: "client" }, merge: { matchCount: 7, builtAt: 1700, teamReg: null, hotCollector: null, matchIdBackfill: null }, interval: 1000, archiveInterval: 10000, ...settings };
  };
  h.drain = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  h.fire = (index = 0) => [...h.timers.values()][index]?.();
  h.errorView = e => ({ name: e?.name, message: e?.message, primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.reset();
  globalThis.Date = class extends originalDate { constructor(...args) { super(...(args.length ? args : [h.clock])); } static now() { return h.clock; } };
  globalThis.setInterval = (callback, interval) => { h.enter("setInterval", interval); const handle = { id: ++h.seq, interval }; h.timers.set(handle, callback); return handle; };
  globalThis.clearInterval = handle => { h.enter("clearInterval", handle); h.timers.delete(handle); };
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  process.exit = code => { h.enter("exit", code); };
  for (const name of ["log", "warn", "error"]) console[name] = (...args) => h.enter("console:" + name, ...args);
  globalThis.__matcherLoopFixture = h;
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  const heartbeat = 'export const writeMatcherHeartbeat=(...a)=>globalThis.__matcherLoopFixture.enter("heartbeat",...a),readMatcherHeartbeat=()=>null,sanitizeMatcherHeartbeat=()=>null,isMatcherRunning=()=>false,sanitizeComposerHeartbeat=()=>null;export const COMPOSER_HEARTBEAT_PATH="unused-test-path";';
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === guardUrl) return next(spec, ctx);
    if (spec === "@changmen/db") return data('export const pruneMatchesOlderThanCollectPast=(...a)=>globalThis.__matcherLoopFixture.read("prune",...a),archiveStaleClientMatchRows=(...a)=>globalThis.__matcherLoopFixture.read("archive",...a),formatArchiveCounts=(...a)=>{globalThis.__matcherLoopFixture.enter("format",...a);return "formatted";};');
    if (spec.endsWith("/config.ts")) return data('const h=globalThis.__matcherLoopFixture;export const MATCHER_INTERVAL_MS=' + String(h.state.interval) + ',MATCHER_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=' + String(h.state.archiveInterval) + ',isComposerWriteEnabled=()=>{h.enter("writeEnabled");return h.state.writes?.length?h.state.writes.shift():h.state.write;},isComposerForceReanchor=()=>{h.enter("reanchor");return h.state.reanchor;};');
    if (spec.endsWith("/env.ts")) return data("export {};");
    if (spec.endsWith("/heartbeat.ts")) return data(heartbeat);
    if (spec.endsWith("/write_guard.ts")) return data('export {withMatcherWriteLock} from ' + JSON.stringify(guardUrl) + ';export const assertComposerMayWrite=(...a)=>globalThis.__matcherLoopFixture.read("guard",...a);');
    if (spec.endsWith("/match_merge_once.ts")) return data('export const ensureTeamPlugin=(...a)=>globalThis.__matcherLoopFixture.read("ensure",...a),matchMergeOnce=(...a)=>globalThis.__matcherLoopFixture.read("merge",...a);');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } });
  return h;
}
