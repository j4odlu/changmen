/// <reference path="../../types/db-composer-snapshot.d.ts" />
/// <reference path="../../types/db-snapshot-cache.d.ts" />
/// <reference path="../../types/db-team-revision.d.ts" />
/**
 * 读取合场输入快照；挂 team plugin；可选 autoRegister。
 *
 * clientRows = 全量（含 home_gb / pm_sport），供 sticky + ended
 * alignClientRows 与 clientRows 来自同一次含 ended 的版本化读取。
 */
import * as db from "@changmen/db";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";

import type { PlatformMatchBuckets } from "../normalize/types.ts";
import type { ClientMatchSnapshot, PlatformMatchesSnapshot, SnapshotObject } from "../../types/snapshot-cache.ts";
import type { CanonicalNameSyncResult, ComposerSnapshot, ComposerSnapshotBinding, ComposerSnapshotBindings, LoadSnapshotOptions, MatchRowInBuckets, NormalizedMatches } from "../../types/composer-snapshot.ts";
import type { TeamRegistrationResult } from "../../types/team-registration.ts";

let _pluginReady: Promise<void> | null = null;
/** @type {string|null} */
let _pluginMapsRevision: string | null = null;

export function normalizeMatchesShape<S extends PlatformMatchBuckets>(raw: S | null | undefined): NormalizedMatches<MatchRowInBuckets<S>> {
  type Row = MatchRowInBuckets<S>;
  const out: Record<string, Record<string, Row | null | undefined>> = {};
  for (const [provider, block] of Object.entries(raw || {})) {
    if (!block)
      continue;
    if (Array.isArray(block)) {
      out[provider] = {};
      for (const m of block as readonly (Row | null | undefined)[]) {
        if (m?.SourceMatchID != null)
          out[provider][String(m.SourceMatchID)] = m;
      }
    }
    else if (typeof block === "object") {
      out[provider] = block as Readonly<Record<string, Row | null | undefined>>;
    }
  }
  return out;
}

export async function ensureTeamPlugin(): Promise<void> {
  let revision: string | null = null;
  try {
    if (typeof db.fetchTeamMapsRevision === "function")
      revision = await db.fetchTeamMapsRevision();
  }
  catch (err) {
    console.warn("[match-composer] fetchTeamMapsRevision:", (err as { message?: unknown }).message);
  }

  if (_pluginReady && revision != null && revision === _pluginMapsRevision)
    return _pluginReady;
  if (_pluginReady && revision == null)
    return _pluginReady;

  if (_pluginReady && revision != null && revision !== _pluginMapsRevision) {
    console.log(
      `[match-composer] team-resolver 映射变更 ${_pluginMapsRevision} → ${revision}，重载`,
    );
  }

  _pluginMapsRevision = revision;
  _pluginReady = (async () => {
    try {
      const { loadAndCreatePlugin } = await import("@changmen/team-resolver/team_db");
      const plugin = await loadAndCreatePlugin();
      setTeamPlugin(plugin);
    }
    catch (err) {
      console.warn("[match-composer] team-resolver 加载失败:", (err as { message?: unknown }).message);
      _pluginMapsRevision = null;
    }
  })();
  return _pluginReady;
}

export function resetTeamPluginCache(): void {
  _pluginReady = null;
  _pluginMapsRevision = null;
}

function enrichMatchesRawWithDbBindings(matchesRaw: PlatformMatchesSnapshot, bindingsByClientId: ComposerSnapshotBindings | null): PlatformMatchesSnapshot {
  if (!matchesRaw || !bindingsByClientId?.size)
    return matchesRaw;
  for (const [cmId, bindings] of bindingsByClientId.entries()) {
    const list: readonly ComposerSnapshotBinding[] = Array.isArray(bindings) ? bindings : [];
    for (const b of list) {
      const plat = b.platform || b.Platform;
      const sid = String(b.source_match_id ?? b.SourceMatchID ?? "");
      if (!plat || !sid)
        continue;
      const rows = matchesRaw[plat];
      if (!Array.isArray(rows))
        continue;
      const hit = rows.find(m => String(m!.SourceMatchID) === sid);
      if (hit) {
        hit.ClientMatchId = Number(cmId);
        hit.client_match_id = Number(cmId);
        hit.match_id = Number(cmId);
      }
    }
  }
  return matchesRaw;
}

/**
 * @returns {Promise<object>}
 */
export async function loadSnapshot({ registerTeams = true }: LoadSnapshotOptions = {}): Promise<ComposerSnapshot> {
  await db.initLastWrittenIds?.();

  let matchesRaw: PlatformMatchesSnapshot = {};
  let bets: SnapshotObject = {};
  let timers: SnapshotObject = {};
  /** @type {object[]} 全量：sticky / ended / project existing */
  let clientRows: ClientMatchSnapshot["rows"] = [];
  /** @type {object[]} align 挂靠专用（可等于 clientRows） */
  let alignClientRows: ClientMatchSnapshot["rows"] = [];
  let clientMatchSnapshotVersion: string | null = null;
  let teamReg: TeamRegistrationResult | null = null;
  let nameSync: CanonicalNameSyncResult | null = null;

  if (db.isMatcherStoreReady()) {
    matchesRaw = await db.fetchPlatformMatches({ strict: true });
    bets = await db.fetchPlatformBets({ strict: true });
    timers = await db.fetchLiveTimers({ strict: true });
    if (!matchesRaw || !bets || !timers) throw new Error("matcher input snapshot unavailable; abort compose");
    const lifecycleSnapshot = await db.fetchClientMatchesAll({ snapshot: true });
    if (!lifecycleSnapshot)
      throw new Error("client_matches lifecycle snapshot unavailable; abort compose");
    clientRows = lifecycleSnapshot.rows;
    alignClientRows = clientRows;
    clientMatchSnapshotVersion = lifecycleSnapshot.version;
  }

  const platformBindingsByClientId = db.isMatcherStoreReady()
    ? await db.fetchAllPlatformMatchBindings()
    : null;
  if (platformBindingsByClientId?.size)
    enrichMatchesRawWithDbBindings(matchesRaw, platformBindingsByClientId);

  if (registerTeams && db.isMatcherStoreReady()) {
    try {
      const { autoRegisterTeams } = await import(
        "../../ops/auto_register_teams.ts"
      );
      teamReg = await autoRegisterTeams(matchesRaw);
    }
    catch (err) {
      console.warn("[match-composer] autoRegisterTeams:", (err as { message?: unknown }).message);
    }
    try {
      if (typeof db.syncCanonicalTeamNamesFromOb === "function")
        nameSync = await db.syncCanonicalTeamNamesFromOb();
    }
    catch (err) {
      console.warn("[match-composer] syncCanonicalTeamNamesFromOb:", (err as { message?: unknown }).message);
    }
    if ((teamReg?.registered! > 0) || (nameSync?.updated! > 0))
      resetTeamPluginCache();
  }
  await ensureTeamPlugin();

  const matches = normalizeMatchesShape(matchesRaw);
  const platformOverrides = db.isMatcherStoreReady()
    ? await db.fetchClientMatchPlatformOverrides()
    : {};

  return {
    matches,
    matchesRaw,
    bets,
    timers,
    clientRows,
    alignClientRows,
    clientMatchSnapshotVersion,
    clientMatchSnapshotScope: "all",
    platformOverrides,
    platformBindingsByClientId,
    teamReg,
    nameSync,
  };
}
