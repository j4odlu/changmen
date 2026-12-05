import net from "node:net";
import { registerHooks } from "node:module";

/** Isolated child: real runtime ports and bypass config, scripted shared-auth host decisions. */
export async function installMatcherAccessFixture() {
  const runtimeUrl = new URL("../../runtime_ports.ts", import.meta.url).href;
  const configUrl = new URL("../../lib/auth_config.ts", import.meta.url).href;
  const runtime = await import(runtimeUrl);
  const h = { trace: [], state: {}, gates: new Map(), marker: Error("matcher access fixture"), networkAttempts: 0, realBoundaryImports: 0, host: null, runtime };
  h.enter = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; } };
  h.hostFor = () => {
    const host = {
      resolveMatcherUser(req, deps) { h.enter("resolve", req, deps, this === host); return h.gates.has("resolve") ? h.gates.get("resolve").then(() => h.state.resolved) : h.state.resolved; },
      canAccessMatcherUi(user) { h.enter("permission", user, this === host); return h.state.permission; },
      validSessionCsrf(req, session) { h.enter("csrf", req, session, this === host); return h.state.csrf; },
    };
    return host;
  };
  h.reset = (settings = {}) => {
    h.trace = []; h.gates.clear(); h.state = { resolved: { user: { role: "admin" } }, permission: true, csrf: true, headersSent: false, nextResult: "next", ...settings };
    process.env.NODE_ENV = h.state.nodeEnv ?? "test"; process.env.MATCHER_SKIP_AUTH = h.state.skip ?? "0";
    h.host = h.hostFor(); runtime.configureMatcherRuntime({ auth: h.state.noHost ? null : h.host });
  };
  h.request = (headers = {}, options = {}) => ({ headers, path: "/api/test", url: "/api/test?x=1", method: "POST", ...options });
  h.response = () => {
    const res = {};
    Object.defineProperty(res, "headersSent", { enumerable: true, get() { h.enter("headersSent"); return h.state.headersSent; } });
    res.status = code => { h.enter("status", code); return res; };
    res.json = payload => { h.enter("json", payload); return "sent"; };
    return res;
  };
  h.next = () => { h.enter("next"); return h.state.nextReject ? Promise.reject(h.marker) : h.state.nextPromise ? Promise.resolve(h.state.nextResult) : h.state.nextResult; };
  // Observe rejected values without invoking their getters a second time.
  const errorField = (e, key) => { for (let obj = e == null ? null : Object(e); obj; obj = Object.getPrototypeOf(obj)) { const descriptor = Object.getOwnPropertyDescriptor(obj, key); if (descriptor) return Object.hasOwn(descriptor, "value") ? descriptor.value : { accessor: true }; } };
  h.errorView = e => ({ name: errorField(e, "name"), message: errorField(e, "message"), primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.drain = async () => { for (let i = 0; i < 16; i++) await Promise.resolve(); };
  h.reset();
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  console.error = (...args) => h.enter("console:error", ...args);
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === runtimeUrl || spec === configUrl) return next(spec, ctx);
    if (spec.endsWith("/runtime_ports.ts")) return next(runtimeUrl, ctx);
    if (spec.endsWith("/auth_config.ts")) return next(configUrl, ctx);
    if (spec.startsWith("@changmen/db") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } });
  return h;
}
