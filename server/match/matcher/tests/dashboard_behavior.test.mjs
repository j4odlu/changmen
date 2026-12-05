import assert from "node:assert/strict";
import { afterEach, beforeEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ trace: [], state: {}, marker: Error("dashboard fixture"), ports: {} }));
function port(name) { return (...args) => { h.trace.push([name, ...args]); return h.ports[name](...args); }; }
vi.mock("@changmen/db", () => ({ fetchClientMatchesAll: port("all"), fetchClientMatchesForAlign: port("lifecycle"), fetchClientMatchesHiddenCount: port("count"), fetchPlatformPmSports: port("pm"), fetchLatestClientMatchBuiltAt: port("built"), fetchPlatformMatchesForHiddenClientMatches: port("venues"), loadTeamMapsForMatcher: port("maps") }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ fetchMatcherRdsSnapshot: port("snapshot") }));
vi.mock("../lib/heartbeat.ts", () => ({ readMatcherHeartbeat: () => h.state.heartbeat, sanitizeMatcherHeartbeat: value => value, isMatcherRunning: () => h.state.alive, STALE_FACTOR: 2.5 }));
vi.mock("../ui/matcher_process.ts", () => ({ getEmbeddedMatcherState: () => h.state.embedded, isManagedByServer: () => h.state.managed }));
vi.mock("../ray_prematch_result_guard.ts", () => ({ filterRayRiskMatches: (...args) => { h.trace.push(["rayFilter", ...args]); return args[0]; }, readRayRiskIds: () => h.state.rayIds }));
vi.mock("../ui/merge_mode.ts", () => ({ enrichClientMatchesMergeMode: (...args) => { h.trace.push(["enrich", ...args]); return args[0]; } }));
vi.mock("../lib/config.ts", () => ({ MATCHER_INTERVAL_MS: 1000, isMatcherProduction: () => h.state.production, isComposerStickyOrientation: () => true }));
import { boundClientMatchId, buildRayRiskMatches, clientMatchWithPmStatus, computeRecommendations, dashboardRowsFromSnapshot, fetchMatcherDashboard, fetchMatcherHiddenClientMatches, getMatcherStatus, isPlatformMatchLinkedForRec, summarizeMatcherDashboard } from "../ui/matcher_data.ts";
const time = 1800000000000;
const row = (platform = "Polymarket", extra = {}) => ({ platform, source_match_id: platform, source_game_id: "lol", start_time: time, home: "Alpha", away: "Beta", ...extra });
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(time); h.trace = []; h.state = { heartbeat: null, alive: false, embedded: { running: false, pid: null }, managed: false, production: false, rayIds: [] };
  h.ports = Object.fromEntries(["all", "lifecycle", "count", "pm", "built", "venues", "maps", "snapshot"].map(name => [name, vi.fn()])); h.ports.all.mockResolvedValue([]); h.ports.lifecycle.mockResolvedValue([]); h.ports.count.mockResolvedValue(0); h.ports.pm.mockResolvedValue(new Map()); h.ports.built.mockResolvedValue(null); h.ports.venues.mockResolvedValue([]); h.ports.maps.mockResolvedValue({}); h.ports.snapshot.mockResolvedValue({ clientRows: [], matchesRaw: {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
it("retains bound-ID nullish priority, numeric conversion and zero", () => {
  assert.equal(boundClientMatchId({ bound_client_match_id: "", match_id: 7 }), null); assert.equal(boundClientMatchId({ bound_client_match_id: null, match_id: "7" }), 7); assert.equal(boundClientMatchId({ bound_client_match_id: 0 }), 0); assert.equal(boundClientMatchId({ match_id: "bad" }), null);
});
it("does not prune supplied client rows based on another platform snapshot", () => {
  assert.equal(isPlatformMatchLinkedForRec(row(), [{ id: 7, matchs: { Polymarket: "Polymarket" } }], {}), true);
});
it("groups swapped team names and preserves source object identity", () => {
  const a = row(), b = row("PredictFun", { home: "Beta", away: "Alpha" }); const rec = computeRecommendations([a, b])[0]; assert.equal(rec.matches[0], a); assert.equal(rec.matches[1], b); assert.equal(rec.confidence, 0.8);
});
it("uses rounded half-hour buckets rather than a sliding time window", () => {
  const boundary = Math.round(time / 1800000) * 1800000 + 900000; assert.equal(computeRecommendations([row("Polymarket", { start_time: boundary - 1 }), row("PredictFun", { start_time: boundary })]).length, 0);
});
it("requires distinct platforms and leaves fully linked groups out", () => {
  assert.deepEqual(computeRecommendations([row(), row()]), []); assert.deepEqual(computeRecommendations([row("Polymarket", { match_id: 7 }), row("PredictFun", { match_id: 7 })]), []);
});
it("retains a group if any source is unbound and excludes ended sources", () => {
  assert.equal(computeRecommendations([row("Polymarket", { match_id: 7 }), row("PredictFun")]).length, 1); assert.deepEqual(computeRecommendations([row("Polymarket", { ended_client_match_id: 7 }), row("PredictFun")]), []);
});
it("caps confidence and preserves time sort order", () => {
  const recs = computeRecommendations([row(), row("PredictFun"), row("Limitless"), row("OB", { source_game_id: "1" }), row("RAY", { source_game_id: "1" })]); assert.equal(recs[0].confidence <= 1, true); assert.equal(recs[0].startTime, time);
});
it("normalizes time without cloning nested metadata or the PM source", () => {
  const metadata = {}, pm_sport = { status: "running" }, input = Object.freeze({ start_time: time / 1000, metadata, pm_sport }); const result = clientMatchWithPmStatus(input); assert.notEqual(result, input); assert.equal(result.metadata, metadata); assert.equal(result.pm_sport, pm_sport); assert.equal(result.start_time, time);
});
it("retains raw alias precedence, live normalization and sorted platform rows", () => {
  const rows = dashboardRowsFromSnapshot({ PB: [{ SourceMatchID: 0, source_match_id: "fallback", SourceGameID: "", source_game_id: "cs2", StartTime: time + 1, Home: false, home: "fallback", IsLive: " TRUE ", RotNum: " 7 " }], OB: [{ SourceMatchID: "o", StartTime: time }] }, []); assert.equal(rows[0].platform, "OB"); assert.equal(rows[1].source_match_id, "0"); assert.equal(rows[1].home, false); assert.equal(rows[1].is_live, true); assert.equal(rows[1].rot_num, "7");
});
it("preserves ended ownership while keeping inactive bindings separate from active matches", () => {
  const rows = dashboardRowsFromSnapshot({ OB: [{ SourceMatchID: "o" }] }, [], [{ id: "42", ended_at: 1, matchs: { OB: "o" } }]); assert.deepEqual([rows[0].match_id, rows[0].bound_client_match_id, rows[0].ended_client_match_id], [null, 42, 42]);
});
it("summarizes linked and recommendation counts with fixed sample limits", () => {
  const sources = Array.from({ length: 25 }, (_, i) => row("OB", { source_match_id: String(i), match_id: i < 10 ? i + 1 : null })), clients = sources.slice(0, 10).map((_, i) => ({ id: i + 1 })); const summary = summarizeMatcherDashboard({ platforms: { OB: sources }, clientMatches: clients, recommendations: [{ matches: sources }] }); assert.equal(summary.linkedPlatformMatches, 10); assert.equal(summary.unmatchedPlatformMatches, 15); assert.equal(summary.inRecommendation, 25); assert.equal(summary.samples.linked.length, 8); assert.equal(summary.samples.unmatched.length, 12);
});
it("builds anomaly details only for supplied IDs, in the original ID order", () => {
  const result = buildRayRiskMatches(["2", "1", "2"], [{ id: 7, title: "Merged", matchs: { RAY: "1" } }], [{ source_match_id: "2", home: "A", away: "B" }]); assert.deepEqual(result.map(r => r.rayMatchId), ["2", "1", "2"]); assert.equal(result[0].title, "A vs B"); assert.equal(result[1].title, "Merged");
});
it("starts the three dashboard reads together and filters RAY with persist=false", async () => {
  let release; h.ports.snapshot.mockImplementationOnce(() => new Promise(resolve => { release = resolve; })); const pending = fetchMatcherDashboard(); assert.deepEqual(h.trace.map(call => call[0]), ["snapshot", "count", "lifecycle"]); release({ clientRows: [], matchesRaw: {} }); await pending; assert.deepEqual(h.trace.find(call => call[0] === "rayFilter")[2], { persist: false });
});
it("rejects unknown lifecycle rows before loading PM data or team maps", async () => {
  h.ports.lifecycle.mockResolvedValue(null); await assert.rejects(fetchMatcherDashboard(), /无法确认已结束来源/); assert.equal(h.ports.pm.mock.calls.length, 0); assert.equal(h.ports.maps.mock.calls.length, 0);
});
it("retains the initial RAY read/filter before rejecting missing lifecycle data", async () => {
  h.ports.lifecycle.mockResolvedValue(null); await assert.rejects(fetchMatcherDashboard()); assert.equal(h.trace.filter(row => row[0] === "rayFilter").length, 1);
});
it("loads PM states only for present PM sources and enriches without mutating the source snapshot", async () => {
  const client = { id: 7, matchs: { Polymarket: "p" }, start_time: time }, snapshot = { clientRows: [client], matchesRaw: { Polymarket: [{ SourceMatchID: "p", SourceGameID: "lol", StartTime: time, Home: "Alpha", Away: "Beta" }] } }; const before = structuredClone(snapshot); h.ports.snapshot.mockResolvedValue(snapshot); h.ports.pm.mockResolvedValue(new Map([["p", { status: "running" }]])); const result = await fetchMatcherDashboard(); assert.deepEqual(h.ports.pm.mock.calls[0][0], ["p"]); assert.equal(result.platforms.Polymarket[0].pm_match_status.kind, "live"); assert.deepEqual(snapshot, before); assert.equal(result.clientMatches[0].id, 7);
});
it("validates both date endpoints before performing database reads", async () => {
  for (const options of [{ startFrom: time }, { startTo: time }, { startFrom: 0, startTo: time }, { startFrom: time, startTo: time }, { startFrom: "bad", startTo: time }]) await assert.rejects(fetchMatcherHiddenClientMatches(options), /无效的开赛日期范围/); assert.equal(h.ports.all.mock.calls.length, 0);
});
it("filters dates before sorting and taking the latest hundred ended rows", async () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ id: i, ended_at: i + 1, start_time: time + i })); rows.push({ id: "outside", ended_at: 999, start_time: time - 1 }, { id: "active", start_time: time + 1 }); h.ports.all.mockResolvedValue(rows); const result = await fetchMatcherHiddenClientMatches({ startFrom: time, startTo: time + 110 }); assert.equal(result.hiddenClientMatchCount, 121); assert.equal(result.hiddenClientMatchFilteredCount, 110); assert.equal(result.hiddenClientMatches.length, 100); assert.equal(result.hiddenClientMatches[0].id, 109); assert.equal(result.hiddenClientMatches.at(-1).id, 10);
});
it("fails closed on non-array hidden data before loading related venues", async () => {
  h.ports.all.mockResolvedValue(null); await assert.rejects(fetchMatcherHiddenClientMatches(), /已结束赛事读取失败/); assert.equal(h.ports.venues.mock.calls.length, 0);
});
it("normalizes hidden venue IDs and fields before loading team maps", async () => {
  h.ports.all.mockResolvedValue([{ id: 7, ended_at: 1 }]); h.ports.venues.mockResolvedValue([{ platform: "OB", source_match_id: 2, match_id: "7", start_time: time / 1000, home: "A", away: "B", is_live: "0" }]); const result = await fetchMatcherHiddenClientMatches(); assert.equal(result.hiddenPlatforms.OB[0].match_id, 7); assert.equal(result.hiddenPlatforms.OB[0].source_match_id, "2"); assert.equal(result.hiddenPlatforms.OB[0].start_time, time); assert.equal(result.hiddenPlatforms.OB[0].is_live, false);
});
it("prefers embedded state over heartbeat and preserves raw heartbeat counters", async () => {
  h.state.embedded = { running: true, pid: 42 }; h.state.heartbeat = { pid: 99, intervalMs: 2000, matchCount: "7", lastRun: time - 10 }; h.state.alive = true; h.state.managed = true; const result = await getMatcherStatus(); assert.equal(result.processSource, "embedded"); assert.equal(result.pid, 42); assert.equal(result.matchCount, "7"); assert.equal(result.ageMs, 10);
});
it("uses the heartbeat when no local loop is running and data freshness at equality", async () => {
  h.state.alive = true; h.state.heartbeat = { pid: 9, intervalMs: 1000, lastRun: time - 1 }; h.ports.built.mockResolvedValue(time - 2500); const result = await getMatcherStatus(); assert.equal(result.processSource, "heartbeat"); assert.equal(result.dataFresh, true); assert.equal(result.canStop, false);
});
it("retains data-only and stale status after comparison UI retirement", async () => {
  h.ports.built.mockResolvedValue(time - 2501); let result = await getMatcherStatus(); assert.equal(result.source, "data_stale"); h.ports.built.mockResolvedValue(time); result = await getMatcherStatus(); assert.equal(result.source, "data_only");
});
it("does not discard active stored client rows when all platform sources disappear", async () => {
  h.ports.snapshot.mockResolvedValue({ clientRows: [{ id: 7, title: "Stored", matchs: { OB: "gone" } }], matchesRaw: {} }); const result = await fetchMatcherDashboard(); assert.equal(result.clientMatches.length, 1); assert.deepEqual(result.platforms, {});
});
