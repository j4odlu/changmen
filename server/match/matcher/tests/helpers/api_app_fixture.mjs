import net from "node:net";
import { registerHooks } from "node:module";

/** Isolated child-only assembly ports; no Express listener, auth host, DB or environment IO. */
export function installApiAppFixture() {
  const h = { trace: [], state: {}, apps: [], marker: Error("API app fixture"), networkAttempts: 0, realBoundaryImports: 0 };
  h.enter = (name, ...args) => { h.trace.push([name, ...args]); if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; } };
  h.reset = (settings = {}) => { h.trace = []; h.apps = []; h.state = { ready: true, skip: false, headersSent: false, ...settings }; };
  h.errorView = e => ({ name: e?.name, message: e?.message, primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.parser = function parser(req, res, next) { next(); };
  h.auth = function auth(req, res, next) { next(); };
  h.express = () => {
    h.enter("express"); const app = function application() {}, handlers = [];
    app.handlers = handlers; app.use = handler => { h.enter("use:" + (handlers.length + 1), handler); handlers.push(handler); return app; }; h.apps.push(app); return app;
  };
  h.ready = () => { h.enter("ready"); return h.state.readiness?.length ? h.state.readiness.shift() : h.state.ready; };
  h.require = { resolve(spec) { h.enter("resolve", spec); return "fixture-iconv-encodings"; } };
  h.response = () => {
    const res = {};
    Object.defineProperty(res, "headersSent", { enumerable: true, get() { h.enter("headersSent"); return h.state.headersSent; } });
    res.status = code => { h.enter("status", code); return res; };
    res.json = payload => { h.enter("jsonResponse", payload); return res; };
    return res;
  };
  h.reset(); globalThis.__apiAppFixture = h;
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  for (const name of ["warn", "error"]) console[name] = (...args) => h.enter("console:" + name, ...args);
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === "node:module") return data('export const createRequire=()=>{const h=globalThis.__apiAppFixture;h.enter("createRequire");return h.require;};');
    if (spec === "express") return data('const h=globalThis.__apiAppFixture;const express=()=>h.express();express.json=()=>{h.enter("jsonParser");return h.parser;};export default express;');
    if (spec === "@changmen/db") return data('export const isMatcherStoreReady=()=>globalThis.__apiAppFixture.ready();');
    if (spec.endsWith("/config.ts")) return data('export const isMatcherSkipAuthEnabled=()=>{const h=globalThis.__apiAppFixture;h.enter("skip");return h.state.skip;};');
    if (spec.endsWith("/env.ts")) return data('globalThis.__apiAppFixture.enter("env");');
    if ((spec.endsWith("/api_routes.js") || spec.endsWith("/api_routes.ts"))) return data('export const registerMatcherApiRoutes=app=>globalThis.__apiAppFixture.enter("routes",app);');
    if ((spec.endsWith("/matcher_auth.js") || spec.endsWith("/matcher_auth.ts"))) return data('export const createMatcherAuthMiddleware=()=>{const h=globalThis.__apiAppFixture;h.enter("auth");return h.auth;};');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Unexpected real DB/storage import"); }
    return next(spec, ctx);
  } });
  return h;
}
