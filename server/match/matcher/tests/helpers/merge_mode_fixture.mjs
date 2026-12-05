import net from "node:net";
import { registerHooks } from "node:module";

/** Child-only fixture: use real pure identity/DB mapping functions, block the pool and resolver IO. */
export async function installMergeModeFixture() {
  const h = { trace: [], state: {}, gates: new Map(), marker: Error("merge mode fixture"), networkAttempts: 0, poolAttempts: 0, realBoundaryImports: 0, installed: null };
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  h.identity = await import("@changmen/match-identity");
  h.enter = (name, ...args) => {
    h.trace.push([name, ...args]);
    if (h.state.failAt === name) { if (h.state.throwOnce) h.state.failAt = null; throw Object.hasOwn(h.state, "throwValue") ? h.state.throwValue : h.marker; }
  };
  h.plugin = { lookupById(platform, id) { h.enter("lookupById", platform, id); return h.state.pluginMaps?.[platform + ":" + id] ?? null; } };
  h.reset = (state = {}) => { h.trace = []; h.gates.clear(); h.state = { ...state }; h.installed = null; h.identity.setTeamPlugin(null); };
  h.hold = name => { let release; h.gates.set(name, new Promise(resolve => { release = resolve; })); return () => { h.gates.delete(name); release(); }; };
  h.drain = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  h.errorView = e => ({ name: e?.name, message: e?.message, primitive: typeof e === "object" ? undefined : e, sameFixtureError: e === h.marker });
  h.load = () => { h.enter("load"); const result = () => Object.hasOwn(h.state, "loadResult") ? h.state.loadResult : h.plugin; return h.gates.has("load") ? h.gates.get("load").then(result) : result(); };
  h.set = plugin => { h.enter("set", plugin); h.identity.setTeamPlugin(plugin); h.installed = plugin; };
  h.basis = (...args) => { h.enter("basis", ...args); return Object.hasOwn(h.state, "basis") ? h.state.basis : h.identity.classifyMergeBasis(...args); };
  h.mapped = (...args) => { h.enter("mapped", ...args); return Object.hasOwn(h.state, "mapped") ? h.state.mapped : h.database.isPlatformMatchRowFullyIdMapped(...args); };
  h.teamId = (...args) => { h.enter("teamId", ...args); return Object.hasOwn(h.state, "teamId") ? h.state.teamId : h.database.resolvePlatformMatchTeamId(...args); };
  h.reset(); globalThis.__mergeModeFixture = h;
  console.warn = (...args) => h.enter("warn", ...args);
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  registerHooks({ resolve(spec, ctx, next) {
    if (spec === "@changmen/db") return data('const h=globalThis.__mergeModeFixture;export const isPlatformMatchRowFullyIdMapped=(...a)=>h.mapped(...a),resolvePlatformMatchTeamId=(...a)=>h.teamId(...a);');
    if (spec === "@changmen/match-identity") return data('const h=globalThis.__mergeModeFixture;export const classifyMergeBasis=(...a)=>h.basis(...a),setTeamPlugin=(...a)=>h.set(...a),PROVIDER_PRIORITY=h.identity.PROVIDER_PRIORITY,normalizeTeam=h.identity.normalizeTeam,resolveCanonicalTeamName=h.identity.resolveCanonicalTeamName;');
    if (spec === "@changmen/team-resolver/team_db") return data('export const loadAndCreatePlugin=()=>globalThis.__mergeModeFixture.load();');
    if (spec === "./common.js" && /\/rds\/rds\/(team_store|team_venue_maps_cols)\.js$/.test(ctx.parentURL || "")) return data('export const getPgPool=()=>{globalThis.__mergeModeFixture.poolAttempts++;throw Error("Database pool forbidden");};');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.realBoundaryImports++; throw Error("Real DB/storage IO forbidden"); }
    return next(spec, ctx);
  } });
  h.database = await import("../../../../../rds/rds/team_store.js");
  return h;
}
