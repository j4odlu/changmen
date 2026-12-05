import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ calls: {}, trace: [], routes: new Map(), production: false, marker: Error("route fixture") }));
const port = name => (...args) => { h.trace.push([name, ...args]); return h.calls[name](...args); };
vi.mock("@changmen/db", () => ({ fetchPlatformMatchesDebugRows: port("debugRows") }));
vi.mock("../link/index.ts", () => Object.fromEntries([["linkPlatformTeams", "linkTeam"], ["linkPlatformToClientMatch", "linkMatch"], ["linkPlatformToPlatform", "linkPlatform"], ["previewLinkAlignment", "previewLink"], ["previewLinkPlatformAlignment", "previewPlatform"], ["previewLinkPlatformTeams", "previewTeam"], ["registerTeamPlatformMap", "registerTeam"], ["setClientMatchPlatformSideOverride", "reverse"]].map(([name, key]) => [name, port(key)])));
vi.mock("../ops/delete_client_match.ts", () => ({ clientMatchToHistory: port("delete") }));
vi.mock("../ops/restore_client_match.ts", () => ({ restoreClientMatch: port("restore") }));
vi.mock("../ops/merge_client_matches.ts", () => ({ mergeClientMatches: port("mergeClient"), previewMergeClientMatches: port("previewMerge") }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: port("invalidate") }));
vi.mock("../ops/match_merge_once.ts", () => ({ matchMergeOnce: port("merge") }));
vi.mock("../lib/config.ts", () => ({ isMatcherProduction: () => h.production }));
vi.mock("../ui/matcher_api_log.ts", () => ({ logMatcherApiOk: port("logOk"), logMatcherApiErr: port("logErr"), logMatcherApiWarn: port("logWarn") }));
vi.mock("../ui/matcher_data.ts", () => ({ fetchMatcherDashboard: port("dashboard"), fetchMatcherHiddenClientMatches: port("hidden"), getMatcherStatus: port("statusRead"), summarizeMatcherDashboard: port("summary") }));
vi.mock("../ui/matcher_process.ts", () => ({ startMatcherProcess: port("start"), stopMatcherProcess: port("stop") }));
const routes = [
  ["GET /api/link-preview", "previewLink", 400], ["GET /api/link-platform-preview", "previewPlatform", 400],
  ["POST /api/link-match", "linkMatch", 400], ["POST /api/link-platform-match", "linkPlatform", 400],
  ["GET /api/link-team-preview", "previewTeam", 400], ["POST /api/link-team", "linkTeam", 400],
  ["POST /api/register-team-map", "registerTeam", 400], ["DELETE /api/client-match/:id", "delete", 400],
  ["POST /api/client-match/:id/restore", "restore", 400], ["POST /api/client-match/:id/reverse", "reverse", 400],
  ["GET /api/merge-preview", "previewMerge", 400], ["POST /api/merge-client-matches", "mergeClient", 400],
  ["GET /api/data", "dashboard", 500], ["GET /api/hidden-client-matches", "hidden", 500],
  ["GET /api/matcher-status", "statusRead", 500], ["POST /api/matcher/start", "start", 500],
  ["POST /api/matcher/stop", "stop", 500], ["POST /api/match-merge", "merge", 500],
  ["POST /api/rebuild", "merge", 500], ["GET /api/debug", "dashboard", 200],
];
beforeEach(async () => {
  h.trace = []; h.routes = new Map(); h.production = false;
  h.calls = Object.fromEntries([...new Set([...routes.map(row => row[1]), "debugRows", "summary", "logOk", "logErr", "logWarn", "invalidate"])].map(name => [name, vi.fn().mockReturnValue({ ok: true, summary: "fixture" })]));
  h.calls.merge.mockResolvedValue({ matchCount: 7, teamReg: { registered: 2 }, alignStats: { alignedById: 1, alignedByName: 3 }, matchIdBackfill: { updated: 4 } }); h.calls.debugRows.mockResolvedValue([]); h.calls.start.mockResolvedValue({ ok: true }); h.calls.stop.mockResolvedValue({ ok: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const module = await import("../ui/api_routes.ts"); module.registerMatcherApiRoutes(Object.fromEntries(["get", "post", "delete"].map(method => [method, (path, handler) => h.routes.set(method.toUpperCase() + " " + path, handler)])));
});
afterEach(() => vi.restoreAllMocks());
const request = extra => ({ query: { platform: "OB", sourceMatchId: "o", clientMatchId: "42" }, params: { id: "42" }, body: { platform: "OB", sourceMatchId: "o", clientMatchId: "42", reversed: true }, ...extra });
const response = () => { const res = { code: 200, payload: undefined }; res.status = vi.fn(code => { res.code = code; return res; }); res.json = vi.fn(payload => { res.payload = payload; return res; }); return res; };
const invoke = async (name, req = request()) => { const res = response(); await h.routes.get(name)(req, res); return res; };
it("registers exactly the existing 20 method/path pairs in the same order", () => assert.deepEqual([...h.routes.keys()], routes.map(row => row[0])));
it.each(routes)("preserves successful dispatch for %s", async (name, operation) => { const res = await invoke(name); assert.equal(res.code, 200); assert.equal(h.calls[operation].mock.calls.length, 1); assert.equal(res.json.mock.calls.length, 1); });
it.each(routes)("preserves business-error response for %s", async (name, operation, code) => { h.calls[operation].mockRejectedValueOnce(h.marker); const res = await invoke(name); assert.equal(res.code, code); assert.equal(res.payload.error, "route fixture"); });
it("forwards query values without coercing arrays or nested values", async () => {
  const platform = ["OB"], sourceMatchId = { keep: true }, clientMatchId = 0; await invoke("GET /api/link-preview", request({ query: { platform, sourceMatchId, clientMatchId } })); const value = h.calls.previewLink.mock.calls[0][0]; assert.equal(value.platform, platform); assert.equal(value.sourceMatchId, sourceMatchId); assert.equal(value.clientMatchId, clientMatchId);
});
it("keeps strict boolean reverse overrides for link routes", async () => {
  for (const reversed of [true, false, 0, 1, "false", null, undefined]) { await invoke("POST /api/link-match", request({ body: { reversed } })); assert.equal(h.calls.linkMatch.mock.calls.at(-1)[0].reversed, typeof reversed === "boolean" ? reversed : undefined); }
});
it("uses nullish venue aliases rather than truthy fallback for team registration", async () => {
  await invoke("POST /api/register-team-map", request({ body: { venue: "", platform: "OB", venueId: 0, platformId: "fallback", venueName: null, platformName: "name", gameCode: "cs2" } })); assert.deepEqual(h.calls.registerTeam.mock.calls[0][0], { platform: "", platformId: 0, platformName: "name", gameCode: "cs2" });
});
it("returns existing already_registered conflict and warning fields", async () => {
  h.calls.registerTeam.mockRejectedValueOnce({ code: "already_registered", message: "exists" }); const res = await invoke("POST /api/register-team-map"); assert.equal(res.code, 409); assert.deepEqual(res.payload, { ok: false, error: "exists", code: "already_registered" }); assert.equal(h.calls.logWarn.mock.calls.length, 1); assert.equal(h.calls.logErr.mock.calls.length, 0);
});
it("retains repeated registration error code getter reads", async () => {
  let reads = 0; h.calls.registerTeam.mockRejectedValueOnce({ message: "exists", get code() { reads++; return "already_registered"; } }); await invoke("POST /api/register-team-map"); assert.equal(reads, 3);
});
it("keeps reverse update, invalidation, queued merge, log and response ordering", async () => {
  await invoke("POST /api/client-match/:id/reverse", request({ body: { platform: "OB", reversed: "false" } })); assert.deepEqual(h.trace.map(row => row[0]), ["reverse", "invalidate", "merge", "logOk"]); assert.equal(h.calls.reverse.mock.calls[0][0].reversed, true); assert.deepEqual(h.calls.invalidate.mock.calls[0][0], ["clientMatches", "platformMatches"]); assert.deepEqual(h.calls.merge.mock.calls[0][0], { afterInFlight: true });
});
it("preserves committed reverse effects if the following merge fails", async () => {
  h.calls.merge.mockRejectedValueOnce(h.marker); const res = await invoke("POST /api/client-match/:id/reverse"); assert.equal(res.code, 400); assert.equal(h.calls.reverse.mock.calls.length, 1); assert.equal(h.calls.invalidate.mock.calls.length, 1); assert.equal(h.calls.logOk.mock.calls.length, 0);
});
it("retains update spread precedence and overwrites only matchMerge summary", async () => {
  const meta = {}; h.calls.reverse.mockResolvedValueOnce({ ok: false, metadata: meta, matchMerge: "old" }); const res = await invoke("POST /api/client-match/:id/reverse"); assert.equal(res.payload.ok, false); assert.equal(res.payload.metadata, meta); assert.deepEqual(res.payload.matchMerge, { matchCount: 7 });
});
it("blocks production stop before calling process control", async () => {
  h.production = true; const res = await invoke("POST /api/matcher/stop"); assert.equal(res.code, 403); assert.equal(h.calls.stop.mock.calls.length, 0); assert.match(res.payload.error, /生产环境禁止停止/);
});
it("returns downstream start/stop refusal as 409 with unchanged result identity", async () => {
  for (const [route, key] of [["POST /api/matcher/start", "start"], ["POST /api/matcher/stop", "stop"]]) { const refused = { ok: false, metadata: {} }; h.calls[key].mockResolvedValueOnce(refused); const res = await invoke(route); assert.equal(res.code, 409); assert.equal(res.payload, refused); }
});
it("keeps both merge aliases and their distinct logging labels", async () => {
  for (const route of ["/api/match-merge", "/api/rebuild"]) { const res = await invoke("POST " + route); assert.deepEqual(h.calls.merge.mock.calls.at(-1)[0], { afterInFlight: true }); assert.equal(h.calls.logOk.mock.calls.at(-1)[0], route); assert.equal(res.payload.matchMerge, await h.calls.merge.mock.results.at(-1).value); assert.deepEqual(res.payload.logLines, ["赛事合并完成 · client_matches 7 场", "自动收录队伍 2 条", "未匹配对齐 · ID 1 · 队名+时间 3", "回写 match_id 4 条"]); }
});
it("starts both debug reads before either promise completes", async () => {
  let release; h.calls.dashboard.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = invoke("GET /api/debug"); await Promise.resolve(); assert.equal(h.calls.debugRows.mock.calls.length, 1); release({ keep: true }); await pending;
});
it("debug retains all row counts and first two samples in input order", async () => {
  h.calls.debugRows.mockResolvedValueOnce([{ platform: "OB", home: "a" }, { platform: "OB", home: "b" }, { platform: "OB", home: "c" }, { platform: "RAY", home: "d" }]); const res = await invoke("GET /api/debug"); assert.equal(res.payload.rds.total, 4); assert.equal(res.payload.rds.byPlatform.OB.count, 3); assert.deepEqual(res.payload.rds.byPlatform.OB.sample.map(row => row.home), ["a", "b"]);
});
it("keeps preview errors free of ok fields and status errors marked running false", async () => {
  h.calls.previewLink.mockRejectedValueOnce(h.marker); assert.deepEqual((await invoke("GET /api/link-preview")).payload, { error: "route fixture" }); h.calls.statusRead.mockRejectedValueOnce(h.marker); assert.deepEqual((await invoke("GET /api/matcher-status")).payload, { running: false, error: "route fixture" });
});
it("preserves null error behavior instead of normalizing thrown values", async () => {
  h.calls.registerTeam.mockRejectedValueOnce(null); await assert.rejects(invoke("POST /api/register-team-map"), TypeError); h.calls.previewLink.mockRejectedValueOnce(null); await assert.rejects(invoke("GET /api/link-preview"), TypeError);
});
