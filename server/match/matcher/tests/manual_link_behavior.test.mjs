import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
import { createManualLinkState } from "./helpers/manual_link_fixture.mjs";
const state = vi.hoisted(() => ({ h: null }));
function port(name) { return (...args) => state.h.call(name, ...args); }
vi.mock("@changmen/db", () => Object.fromEntries(["nextManualGbTeamId", "updateCanonicalTeamById", "fetchCanonicalTeamExact", "findCanonicalTeamByNormalizedName", "insertCanonicalTeam", "getClientMatchIdAdapter", "fetchPlatformMatchRow", "fetchClientMatchRow", "fetchPlatformMatchesHomeAway", "setPlatformMatchId", "patchClientMatchMatchs", "setClientMatchPlatformSideOverride", "upsertTeamPlatformMaps", "fetchTeamPlatformMap", "countTeamMapsForGbId", "reassignGbTeamId"].map(name => [name, port(name)])));
vi.mock("../runtime_ports.ts", () => ({ collectorRuntime: { patchCollectorMatchClientIds: port("patchCollectorMatchClientIds") } }));
vi.mock("../ops/match_merge_once.ts", () => ({ ensureTeamPlugin: port("ensureTeamPlugin"), invalidateTeamPlugin: port("invalidateTeamPlugin"), matchMergeOnce: port("matchMergeOnce") }));
vi.mock("../ops/rds_snapshot_cache.ts", () => ({ invalidateMatcherRdsSnapshot: port("invalidateMatcherRdsSnapshot") }));
vi.mock("../ui/merge_mode.ts", () => ({ resetMatcherUiTeamPlugin: port("resetMatcherUiTeamPlugin") }));
vi.mock("../lib/env.ts", () => ({}));
import { setTeamPlugin } from "@changmen/match-identity";
import * as link from "../link/index.ts";
const clientInput = { platform: "Polymarket", sourceMatchId: "p", clientMatchId: 7 };
const platformInput = { platform: "Polymarket", sourceMatchId: "p", targetPlatform: "PredictFun", targetMatchId: "f" };
const teamInput = { a: { platform: "PB", platformId: "alpha", platformName: "Alpha", gameCode: "lol" }, b: { platform: "OB", platformId: "beta", platformName: "Alpha", gameCode: "lol" } };
beforeEach(() => { state.h = createManualLinkState(); setTeamPlugin(null); });
it("keeps aligned, reversed and ambiguous team decisions", () => {
  assert.equal(link.analyzeSideAlignment("Alpha", "Beta", "Alpha", "Beta").reversed, false);
  assert.equal(link.analyzeSideAlignment("Alpha", "Beta", "Beta", "Alpha").reversed, true);
  assert.equal(link.analyzeSideAlignment("", "Beta", "Alpha", "Beta").mode, "ambiguous");
});
it("validates incomplete inputs before any IO", async () => {
  await assert.rejects(link.linkPlatformToClientMatch({ ...clientInput, sourceMatchId: "" }), /参数不完整/);
  await assert.rejects(link.linkPlatformToPlatform({ ...platformInput, targetPlatform: "Polymarket" }), /另一个平台/);
  await assert.rejects(link.previewLinkPlatformTeams({ ...teamInput, b: teamInput.a }), /同一支队伍/);
  assert.equal(state.h.trace.length, 0);
});
it("allows the original finite zero ID in preview and client-link validation", async () => {
  assert.equal((await link.previewLinkAlignment({ ...clientInput, clientMatchId: null })).clientMatchId, 0);
  assert.equal(state.h.trace.find(row => row[0] === "fetchClientMatchRow")[1], 0);
});
it("preserves client write, cache invalidation and afterInFlight merge order", async () => {
  const result = await link.linkPlatformToClientMatch(clientInput);
  assert.equal(result.reversed, false); assert.equal(result.teamMapsWritten, 2); assert.equal(result.matchMerge, state.h.state.merge);
  assert.deepEqual(state.h.effects.map(row => row[0]), ["upsertTeamPlatformMaps", "upsertTeamPlatformMaps", "setPlatformMatchId", "patchClientMatchMatchs", "setClientMatchPlatformSideOverride", "patchCollectorMatchClientIds", "invalidateTeamPlugin", "resetMatcherUiTeamPlugin", "invalidateMatcherRdsSnapshot", "matchMergeOnce"]);
  assert.deepEqual(state.h.effects.at(-1)[1], { afterInFlight: true });
});
it("keeps boolean override semantics and rejects unresolved alignment without a boolean", async () => {
  state.h.state.cm = { id: 7, title: "Gamma vs Delta", matchs: {} };
  setTeamPlugin({ lookupById: (_, id) => id === "h" ? 1 : 2, lookupCanonicalName: id => id === "1" ? "Gamma" : "Delta" });
  await assert.rejects(link.linkPlatformToClientMatch({ ...clientInput, reversed: "false" }), /无法自动判断/);
  assert.equal(state.h.effects.length, 0);
  assert.equal((await link.linkPlatformToClientMatch({ ...clientInput, reversed: false })).reversed, false);
});
it("stops after a failed client patch while retaining the prior platform write", async () => {
  state.h.state.failAt = "patchClientMatchMatchs";
  await assert.rejects(link.linkPlatformToClientMatch(clientInput), error => error === state.h.marker);
  assert.equal(state.h.effects.at(-1)[0], "setPlatformMatchId"); assert(!state.h.trace.some(row => row[0] === "matchMergeOnce"));
});
it("propagates post-write merge failure after all prior cache effects", async () => {
  state.h.state.failAt = "matchMergeOnce";
  await assert.rejects(link.linkPlatformToClientMatch(clientInput), error => error === state.h.marker);
  assert.equal(state.h.effects.at(-1)[0], "invalidateMatcherRdsSnapshot");
});
it("previews a new platform pair without allocating its client ID", async () => {
  const preview = await link.previewLinkPlatformAlignment(platformInput);
  assert.equal(preview.clientMatchIdPending, true); assert.equal(state.h.effects.length, 0);
  assert(!state.h.trace.some(row => row[0] === "getClientMatchIdAdapter"));
});
it("reuses pair identity through the real identity adapter without stub insertion", async () => {
  state.h.state.existingMatchId = "88";
  const result = await link.linkPlatformToPlatform(platformInput);
  assert.equal(result.client_match_id, 88); assert(!state.h.effects.some(row => row[0] === "insertClientMatchStub"));
  assert.equal(state.h.effects.filter(row => row[0] === "setPlatformMatchId").length, 2);
});
it("allocates a stub before pair mapping and preserves its native orientation fields", async () => {
  const result = await link.linkPlatformToPlatform(platformInput);
  assert.equal(result.client_match_id, 77); const stub = state.h.effects[0]; assert.equal(stub[0], "insertClientMatchStub");
  assert.equal(stub[2].title, "Alpha vs Beta"); assert.deepEqual(stub[2].matchs, { Polymarket: "p", PredictFun: "f" });
});
it("rejects pairs already attached to different merged matches", async () => {
  state.h.state.pms = { "Polymarket:p": { platform: "Polymarket", source_match_id: "p", home: "Alpha", away: "Beta", match_id: 7 }, "PredictFun:f": { platform: "PredictFun", source_match_id: "f", home: "Alpha", away: "Beta", match_id: 8 } };
  await assert.rejects(link.linkPlatformToPlatform(platformInput), /不同 client_match/); assert.equal(state.h.effects.length, 0);
});
it("normalizes PB stored team IDs without changing the registration response ID", async () => {
  state.h.state.teamMap = null;
  const result = await link.registerTeamPlatformMap({ platform: "PB", platformId: "league-of-legends:alpha", platformName: "Alpha", gameCode: "lol" });
  assert.equal(result.venue_team_id, "league-of-legends:alpha"); assert.equal(state.h.effects[0][1][0].venue_team_id, "alpha@league-of-legends");
  assert(!state.h.trace.some(row => row[0] === "matchMergeOnce"));
});
it("rejects an existing pending registration with already_registered and no write", async () => {
  state.h.state.teamMap = { gb_team_id: null, venue_name: "Alpha" };
  await assert.rejects(link.registerTeamPlatformMap({ platform: "PB", platformId: "alpha", platformName: "Alpha", gameCode: "lol" }), error => error.code === "already_registered");
  assert.equal(state.h.effects.length, 0);
});
it("previews the smaller canonical ID and counts all loser mappings without writes", async () => {
  state.h.state.teamMaps = { "PB:alpha@league-of-legends": { gb_team_id: "20" }, "OB:beta": { gb_team_id: "10" } };
  const preview = await link.previewLinkPlatformTeams(teamInput);
  assert.equal(preview.target_gb_team_id, 10); assert.equal(preview.loser_gb_team_id, 20); assert.equal(preview.maps_reassigned, 4); assert.equal(state.h.effects.length, 0);
});
it("reassigns loser mappings before writing either of the linked teams", async () => {
  state.h.state.teamMaps = { "PB:alpha@league-of-legends": { gb_team_id: 20 }, "OB:beta": { gb_team_id: 10 } };
  const result = await link.linkPlatformTeams(teamInput);
  assert.equal(result.gb_team_id, "10"); assert.equal(result.gb_team_id_merged, true);
  assert.deepEqual(state.h.effects.slice(0, 3).map(row => row[0]), ["reassignGbTeamId", "upsertTeamPlatformMaps", "upsertTeamPlatformMaps"]);
});
it("allocates a manual canonical team only when neither side has an ID", async () => {
  state.h.state.teamMap = null;
  const result = await link.linkPlatformTeams(teamInput);
  assert.equal(result.gb_team_id, "100000"); assert.equal(result.gb_team_id_allocated, true);
  assert.equal(state.h.effects[0][0], "insertCanonicalTeam"); assert.equal(state.h.effects[0][1].updated_by, "手动");
});
it("reuses exact canonical IDs without allocating new IDs", async () => {
  state.h.state.teamMap = null; state.h.state.exact = { id: 2, gb_team_id: "55" };
  assert.equal((await link.linkPlatformTeams(teamInput)).gb_team_id, "55"); assert(!state.h.trace.some(row => row[0] === "nextManualGbTeamId"));
});
it("recovers a raced unique canonical insert through a fresh exact lookup", async () => {
  state.h.state.teamMap = null; state.h.queues.fetchCanonicalTeamExact = [null, { id: 2, gb_team_id: 56 }];
  state.h.state.failAt = "insertCanonicalTeam"; state.h.state.throwValue = { code: "23505", message: "canonical_teams_game_name_key" };
  assert.equal((await link.linkPlatformTeams(teamInput)).gb_team_id, "56");
});
it("retains pending mapping fallback when match-link canonical creation fails", async () => {
  state.h.state.teamMap = null; state.h.state.failAt = "nextManualGbTeamId";
  const result = await link.linkPlatformToClientMatch(clientInput); assert.equal(result.teamMapsWritten, 2);
  assert.equal(state.h.effects[0][1][0].gb_team_id, undefined);
});
it("updates only the side override without cache invalidation or merging", async () => {
  const result = await link.setClientMatchPlatformSideOverride({ clientMatchId: "7", platform: "Polymarket", reversed: "false" });
  assert.equal(result.reversed, true); assert.equal(result.mode, "force_reversed");
  assert.deepEqual(state.h.effects.map(row => row[0]), ["setClientMatchPlatformSideOverride"]);
});
