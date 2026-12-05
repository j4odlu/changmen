import net from "node:net";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";

export const rootExportGroups = {
  "lib/config.ts": ["isComposerWriteEnabled"],
  "lib/write_guard.ts": ["assertComposerMayWrite"],
  "loop.ts": ["startMatcherLoop"],
  "compose/compose_once.ts": ["composeOnce"],
  "compose/loop.ts": ["runComposerOnce", "startComposerLoop"],
  "compose/cluster/merge_clusters.ts": ["applyPlatformBindings", "clusterByGbThenName"],
  "compose/invariants.ts": ["checkBetsWithinPeriods", "checkHomeSlotConsistency", "checkNotSamePhysicalSide", "checkReverseSubsetOfSources", "checkSourcesMatchLockTeams", "checkUnlockedEmpty"],
  "compose/shape/ended_filter.ts": ["filterActiveClientMatches", "isClientMatchEnded"],
  "compose/shape/live_shape.ts": ["applyLiveShape", "filterMultiPlatform"],
  "compose/sides/orientation_lock.ts": ["LOCK_ANCHOR_PLATFORMS", "pickLockFromAnchors", "resolveOrientationLock", "sideModeAgainstLock"],
  "compose/sides/project_sources.ts": ["projectClientMatchSides", "projectList", "projectPlatformSource", "resolveRawSourceForMap"],
  "compose/structure/resolve_structure.ts": ["collectPeriods", "resolveMatchStructure", "resolveRowBo", "resolveRowStructure"],
  "compose/normalize/pb_rotnum_collapse.ts": ["listPbEventIdsForProjection", "listPbRotNumSiblings", "isPbRotGroupCollision"],
  "compose/write_payload.ts": ["clientMatchWriteRow", "gbTeamIdForWrite"],
};

export async function exerciseRootEntry(entry) {
  const expected = Object.values(rootExportGroups).flat().sort();
  assert.deepEqual(Object.keys(entry), expected);
  for (const [file, names] of Object.entries(rootExportGroups)) {
    const leaf = await import(new URL("../../" + file, import.meta.url));
    for (const name of names) assert.equal(entry[name], leaf[name]);
  }
  process.env.MATCH_COMPOSER_WRITE = "0"; assert.equal(entry.isComposerWriteEnabled(), false);
  process.env.MATCH_COMPOSER_WRITE = "1"; assert.equal(entry.isComposerWriteEnabled(), true);
  process.env.MATCH_COMPOSER_WRITE = "0";
  const metadata = { retained: true }, matchs = { OB: "o", Polymarket: "p" }, bets = [], row = { ID: "7", Title: "Alpha vs Beta", Matchs: matchs, Bets: bets, HomeGbTeamId: "11", metadata };
  const payload = entry.clientMatchWriteRow(row, "built", { endedAt: "bad" });
  assert.equal(payload.matchs, matchs); assert.equal(payload.bets, bets); assert.equal(payload.home_gb_team_id, "11"); assert.equal(payload.ended_at, "built"); assert.equal(entry.gbTeamIdForWrite({ _clearGbLock: true }, "away"), 0);
  const selected = entry.filterMultiPlatform([row, { Matchs: { OB: "single" } }]);
  assert.deepEqual(selected, [row]); assert.equal(selected[0], row); assert.equal(selected[0].metadata, metadata);
  const structureRow = { ID: "7", Matchs: { OB: "o" }, Round: 0, metadata }, rows = [structureRow];
  assert.equal(entry.resolveMatchStructure(rows, { matches: { OB: { o: { BO: "3", IsLive: 2 } } }, timers: { OB: { timer: [{ MatchID: "o", roundId: "3", RoundStart: "42" }] } } }), rows);
  assert.equal(rows[0], structureRow); assert.equal(rows[0].metadata, metadata); assert.deepEqual([structureRow.Round, structureRow.RoundStart, structureRow.BO, structureRow._periods], [3, 42, 3, [0, 3]]);
  const active = { ID: 1, Round: 1, Matchs: { OB: "o" } }, ended = { ID: 2, ended_at: 1, Matchs: { OB: "x" } };
  const partition = entry.filterActiveClientMatches([active, ended], { now: 1800000000000, endedAtByClientId: new Map([[2, 1]]) });
  assert.equal(partition.list[0], active); assert.equal(partition.endedList[0], ended); assert.equal(partition.endedCount, 1);
  return { exportNames: expected, leafModules: Object.keys(rootExportGroups), payload, selected, structureRow, partition };
}

/** Keep the real exported modules and block their uninvoked external IO boundaries. */
export function installRootEntryFixture() {
  const h = { networkAttempts: 0, boundaryCalls: [], rootImports: [], blockedImports: [] };
  globalThis.__matcherRootFixture = h;
  const blocked = () => { h.networkAttempts++; throw Error("Network forbidden"); }; globalThis.fetch = blocked; net.Socket.prototype.connect = blocked;
  h.unexpected = name => { h.boundaryCalls.push(name); throw Error("Unexpected IO " + name); };
  const actualRoot = new URL("../../index.ts", import.meta.url);
  const data = source => ({ url: "data:text/javascript," + encodeURIComponent(source), shortCircuit: true });
  process.env.NODE_ENV = "test"; process.env.MATCH_COMPOSER_WRITE = "0";
  registerHooks({ resolve(spec, ctx, next) {
    // The old-source audit preimage must reference the same real leaf modules.
    if (spec.startsWith("./") && /\/matcher\/index\.(?:before\.mjs|js|ts)$/.test(ctx.parentURL || "")) { h.rootImports.push(spec); return next(new URL(spec, actualRoot).href, ctx); }
    if (spec === "@changmen/db") return data('const h=globalThis.__matcherRootFixture;export const DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS=3600000;export const formatArchiveCounts=()=>h.unexpected("formatArchiveCounts"),archiveStaleClientMatchRows=()=>h.unexpected("archive"),pruneMatchesOlderThanCollectPast=()=>h.unexpected("prune");');
    if (spec.endsWith("/lib/env.ts") || spec.endsWith("/lib/env_composer.ts")) return data('export {};');
    const target = spec.startsWith(".") && ctx.parentURL ? new URL(spec, ctx.parentURL).pathname : spec;
    if (target.endsWith("/lib/heartbeat.ts")) return data('const h=globalThis.__matcherRootFixture;export const COMPOSER_HEARTBEAT_PATH="fixture-never-read";export const writeMatcherHeartbeat=()=>h.unexpected("matcherHeartbeat"),writeComposerHeartbeat=()=>h.unexpected("composerHeartbeat"),readMatcherHeartbeat=()=>h.unexpected("readMatcherHeartbeat"),sanitizeMatcherHeartbeat=()=>h.unexpected("sanitizeMatcherHeartbeat"),isMatcherRunning=()=>h.unexpected("isMatcherRunning"),sanitizeComposerHeartbeat=()=>h.unexpected("sanitizeComposerHeartbeat");');
    if (spec === "@changmen/db/client_match_snapshot.js") return data('const h=globalThis.__matcherRootFixture;export const loadClientMatchSnapshot=()=>h.unexpected("loadClientMatchSnapshot"),invalidateClientMatchSnapshot=()=>h.unexpected("invalidateClientMatchSnapshot");');
    if (spec === "@changmen/storage/predictfun_market_index") return data('export const readPredictFunMarketIndex=()=>globalThis.__matcherRootFixture.unexpected("predictFunIndex");');
    if (spec === "@changmen/storage/json_file_store") return data('const h=globalThis.__matcherRootFixture;export const readJsonFile=()=>h.unexpected("readJsonFile"),writeJsonFile=()=>h.unexpected("writeJsonFile");');
    if (spec.startsWith("@changmen/db/") || spec.startsWith("@changmen/storage")) { h.blockedImports.push(spec); throw Error("Real DB/storage import forbidden"); }
    return next(spec, ctx);
  } }); return h;
}
