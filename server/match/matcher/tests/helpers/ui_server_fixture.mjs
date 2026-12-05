import net from "node:net";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

export function createUiServerState() {
  const h = { trace: [], state: {}, handlers: [], apps: [], marker: Error("UI server fixture"), exitMarker: Error("intercepted process exit"), version: 0, networkAttempts: 0, realBoundaryImports: 0 };
  h.reset = (settings = {}) => { h.trace = []; h.handlers = []; h.apps = []; h.counts = {}; h.listener = null; h.gates = new Map(); h.version++; h.state = { ready: true, skip: false, port: 4567, headersSent: false, autoListen: false, ...settings }; };
  h.enter = (name, ...args) => { h.trace.push([name, ...args]); const count = h.counts[name] = (h.counts[name] || 0) + 1; if (h.state.failAt === name && count === (h.state.failNth || 1)) throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; };
  h.init = () => { h.enter("init"); return h.gates.get("init"); };
  h.holdInit = () => { let release; h.gates.set("init", new Promise(resolve => { release = resolve; })); return release; };
  h.ready = () => { h.enter("ready"); return h.state.readiness?.length ? h.state.readiness.shift() : h.state.ready; };
  h.parser = function parser(req, res, next) { next(); };
  h.auth = function auth(req, res, next) { next(); };
  h.require = { resolve(spec) { h.enter("resolve", spec); return "fixture-iconv-encodings"; } };
  h.express = () => {
    h.enter("express"); const app = function application() {};
    app.use = (...args) => { h.enter("use:" + (h.handlers.length + 1), ...args); h.handlers.push(args); return app; };
    app.listen = (port, callback) => { h.enter("listen", port, callback); h.listener = callback; if (h.state.autoListen) callback(); return {}; };
    h.apps.push(app); return app;
  };
  h.static = root => { h.enter("static", root); return function staticHandler(req, res, next) { next(); }; };
  h.errorView = error => { const field = key => { for (let obj = error == null ? null : Object(error); obj; obj = Object.getPrototypeOf(obj)) { const d = Object.getOwnPropertyDescriptor(obj, key); if (d) return Object.hasOwn(d, "value") ? d.value : { accessor: true }; } }; return { name: field("name"), message: field("message"), primitive: typeof error === "object" ? undefined : error, sameFixtureError: error === h.marker, interceptedExit: error === h.exitMarker }; };
  h.response = () => { const res = {}; Object.defineProperty(res, "headersSent", { enumerable: true, get() { h.enter("headersSent"); return h.state.headersSent; } }); res.status = code => { h.enter("status", code); return res; }; res.json = body => { h.enter("response", body); return res; }; return res; };
  h.exit = code => { h.enter("exit", code); throw h.exitMarker; };
  h.reset(); return h;
}

/** Child-only startup assembly; no actual listener, DB, host or environment IO. */
export function installUiServerFixture() {
  const h = createUiServerState(); globalThis.__uiServerFixture = h;
  // Compensate only the relocated old-source preimage; production dirname is unchanged.
  h.entryPath = fileURLToPath(new URL("../../ui/server.js", import.meta.url));
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked; process.exit = h.exit;
  for (const name of ["log", "warn", "error"]) console[name] = (...args) => h.enter("console:" + name, ...args);
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source + "\n// fixture " + h.version), shortCircuit: true });
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === "node:module") return data('export const createRequire=()=>{const h=globalThis.__uiServerFixture;h.enter("createRequire");return h.require;};');
    if (spec === "node:url") return data('export const fileURLToPath=()=>globalThis.__uiServerFixture.entryPath;');
    if (spec === "express") return data('const h=globalThis.__uiServerFixture;const express=()=>h.express();express.json=()=>{h.enter("jsonParser");return h.parser;};express.static=root=>h.static(root);export default express;');
    if (spec === "@changmen/db") return data('const h=globalThis.__uiServerFixture;export const initDatabaseUrl=()=>h.init(),isMatcherStoreReady=()=>h.ready();');
    if (spec.endsWith("/config.ts")) return data('const h=globalThis.__uiServerFixture;export const MATCHER_UI_PORT=h.state.port,isMatcherSkipAuthEnabled=()=>{h.enter("skip");return h.state.skip;};');
    if (spec.endsWith("/env.ts")) return data('globalThis.__uiServerFixture.enter("env");');
    if (spec.endsWith("/api_routes.ts")) return data('export const registerMatcherApiRoutes=app=>globalThis.__uiServerFixture.enter("routes",app);');
    if (spec.endsWith("/matcher_auth.ts")) return data('export const createMatcherAuthMiddleware=()=>{const h=globalThis.__uiServerFixture;h.enter("auth");return h.auth;};');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage forbidden"); }
    return next(spec, ctx);
  } }); return h;
}
