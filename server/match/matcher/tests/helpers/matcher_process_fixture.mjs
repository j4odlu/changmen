import net from "node:net";
import { registerHooks } from "node:module";

/** Isolated child-process ports; process control never reaches a live service. */
export function installMatcherProcessFixture() {
  Object.defineProperty(process, "pid", { value: 4242 });
  const h = { state: {}, trace: [], gates: new Map(), marker: Error("matcher process fixture"), networkAttempts: 0, realBoundaryImports: 0 };
  h.enter = (name, ...args) => {
    h.trace.push([name, ...args]);
    if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; }
  };
  h.read = (name, ...args) => { h.enter(name, ...args); return h.gates.has(name) ? h.gates.get(name).then(() => h.state[name]) : h.state[name]; };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.reset = (settings = {}) => {
    h.trace = []; h.gates.clear();
    h.state = { loop: { running: false, pid: null, intervalMs: 1000 }, read: null, sanitize: null, alive: true, embedded: true, start: { ok: true, pid: 4242, intervalMs: 1000 }, stop: { ok: true, stopped: true, pid: 4242 }, ...settings };
  };
  h.drain = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  h.errorView = e => ({ name: e?.name, message: e?.message, primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.reset();
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  globalThis.__matcherProcessFixture = h;
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  registerHooks({ resolve(spec, ctx, next) {
    if (spec.endsWith("/heartbeat.ts")) return data('const h=globalThis.__matcherProcessFixture;export const readMatcherHeartbeat=()=>h.read("read"),sanitizeMatcherHeartbeat=(...a)=>h.read("sanitize",...a),isMatcherRunning=(...a)=>h.read("alive",...a),clearMatcherHeartbeat=()=>h.read("clear");');
    if (spec.endsWith("/runtime_ports.ts")) return data('export const isEmbeddedMatcher=()=>globalThis.__matcherProcessFixture.read("embedded");');
    if (spec.endsWith("/loop.ts")) return data('const h=globalThis.__matcherProcessFixture;export const getMatcherLoopState=()=>h.read("loop"),startMatcherLoop=(...a)=>h.read("start",...a),stopMatcherLoop=(...a)=>h.read("stop",...a);');
    if (spec.startsWith("@changmen/db") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } });
  return h;
}
