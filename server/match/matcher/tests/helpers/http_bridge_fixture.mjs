import net from "node:net";
import { EventEmitter } from "node:events";
import { registerHooks } from "node:module";

/** Child-only bridge fixture: scripted application, real EventEmitter, no live HTTP listener. */
export function installHttpBridgeFixture() {
  const h = { state: {}, trace: [], marker: Error("HTTP bridge fixture"), next: null, networkAttempts: 0, realBoundaryImports: 0, url: undefined };
  h.enter = (name, ...args) => {
    h.trace.push([name, ...args]);
    if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; }
  };
  h.reset = (settings = {}) => { h.trace = []; h.next = null; h.url = undefined; h.state = { app: "wait", headersSent: false, markHeaders: true, ...settings }; };
  h.errorView = e => ({ name: e?.name, message: e?.message, primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.drain = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  h.app = (req, res, next) => {
    h.enter("app", req, res); h.next = next;
    if (h.state.app === "next") next(h.state.nextError);
    if (h.state.app === "finish") res.emit("finish");
    if (h.state.app === "close") res.emit("close");
    if (h.state.app === "end") res.end("handled");
    if (h.state.app === "promise") return Promise.resolve("ignored app return");
  };
  h.create = () => { h.enter("create"); return Object.hasOwn(h.state, "appValue") ? h.state.appValue : h.app; };
  h.requestResponse = url => {
    h.url = url; let writes = 0;
    const req = { method: "POST", body: { keep: true }, context: { keep: true } };
    Object.defineProperty(req, "url", { enumerable: true, configurable: true, get() { h.enter("get:url"); return h.state.urls?.length ? h.state.urls.shift() : h.url; }, set(value) { h.enter("set:url", value); writes++; if (h.state.failRestore && writes > 1) throw h.marker; h.url = value; } });
    const res = new EventEmitter(), on = res.on;
    res.on = function(event, listener) { h.enter("on:" + event, listener); return on.call(this, event, listener); };
    Object.defineProperty(res, "headersSent", { enumerable: true, configurable: true, get() { h.enter("headersSent"); return h.state.headersSent; } });
    res.writeHead = (code, headers) => { h.enter("writeHead", code, headers); if (h.state.markHeaders) h.state.headersSent = true; };
    res.end = body => { h.enter("end", body); if (h.state.endEvent) res.emit(h.state.endEvent); };
    return { req, res };
  };
  h.reset(); globalThis.__httpBridgeFixture = h;
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  registerHooks({ resolve(spec, ctx, next) {
    if ((spec.endsWith("/create_matcher_api_app.js") || spec.endsWith("/create_matcher_api_app.ts"))) return { url: "data:text/javascript,export const createMatcherApiApp=()=>globalThis.__httpBridgeFixture.create();", shortCircuit: true };
    if (spec.startsWith("@changmen/") && spec !== "@changmen/matcher/ui/http_bridge.js" && !spec.startsWith("@changmen/matcher/ui/http_bridge.")) { h.realBoundaryImports++; throw Error("Unexpected application/DB runtime import"); }
    return next(spec, ctx);
  } });
  return h;
}
