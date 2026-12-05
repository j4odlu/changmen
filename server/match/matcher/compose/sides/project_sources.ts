/**
 * Sources / Reverse 投影。不经 accumulate；直接从 platform_bets 取 native。
 *
 * 禁止 Map0→任意局盘回填：缺原生地图盘就 omit，勿用全场冒充。
 * 仅当 Round===BO 时用 Map0 作为决胜局的投影输入（只 swap 一次）。
 * Polymarket Map0 拷到决胜局后从 Map0 删除，避免同一 token 挂两行。
 * 若 platform_bets 已有该馆原生 Map N，走原生投影、不剥 Map0。
 *
 * PB B1 / S2：主 event（Matchs.PB）缺某 Map 时，从同 rotNum sibling 取该 Map；
 * Source.HomeID / BetID / LineID 仍是那条腿自己的 event；Matchs.PB 不变。
 */
import { parseTitleTeams } from "@changmen/match-identity/teams/match_utils.js";
import { getGameCodeForPlatformId } from "@changmen/shared/catalog/game_catalog";
import { isComposerPbRotnumCollapse } from "../../lib/config.ts";
import { listPbEventIdsForProjection } from "../normalize/pb_rotnum_collapse.ts";
import { rawSourceForMap } from "../normalize/native_bets.ts";
import { resolveRowStructure } from "../structure/resolve_structure.ts";
import { swapBetSource } from "../util/swap.ts";
import {
  findPlatformMatch,
  resolveOrientationLock,
  sideModeAgainstLock,
} from "./orientation_lock.ts";

import type { OptionalIdentityId } from "@changmen/match-identity/types";
import type { PbClientMatchRow } from "../normalize/pb_rotnum_collapse.ts";
import type { NativeBetSource, PlatformBetBuckets, PlatformMatchBuckets, PlatformMatchInput } from "../normalize/types.ts";
import type { StructureRow } from "../structure/resolve_structure.ts";
import type { SwappedBetSource } from "../util/swap.ts";
import type { ExistingOrientationRow, OrientationOptions, OrientationRow, SideMode } from "./orientation_lock.ts";

export type OverrideMode = "force_aligned" | "force_reversed";
/** Source fields retain raw values; projection copies or swaps without coercing them. */
export interface ProjectionSource {
  Type?: unknown;
  BetID?: unknown;
  LineID?: unknown;
  Status?: unknown;
  HomeID?: unknown;
  AwayID?: unknown;
  HomeOdds?: unknown;
  AwayOdds?: unknown;
  HomeMarketID?: unknown;
  AwayMarketID?: unknown;
}
export interface ProjectionBet {
  Map?: unknown;
  Sources?: Record<string, ProjectionSource | null | undefined> | null;
  HomeName?: unknown;
  AwayName?: unknown;
}
export interface ProjectionOmission { platform: string; map: number; reason: string }
export interface ProjectionRow extends OrientationRow, StructureRow {
  ID?: OptionalIdentityId;
  Bets?: ProjectionBet[] | null;
  Reverse?: unknown[] | null;
  SideAlignAmbiguous?: string[] | null;
  _lockSource?: unknown;
  _omitEvents?: ProjectionOmission[];
}
export interface ProjectionOptions extends OrientationOptions {
  matches?: PlatformMatchBuckets | null;
  bets?: PlatformBetBuckets | null;
  existingRow?: ExistingOrientationRow | null;
  platformOverrides?: Readonly<Record<string, Readonly<Record<string, unknown>> | null | undefined>>;
}
export interface ExistingProjectionRow extends ExistingOrientationRow {
  id?: unknown;
  ID?: unknown;
}
export interface ProjectionContext extends ProjectionOptions {
  existingClientRows?: readonly ExistingProjectionRow[] | null;
}
export interface RawSourceOptions<T extends PlatformMatchInput = PlatformMatchInput> {
  platform: string;
  primarySourceMatchId?: OptionalIdentityId;
  mapNum: unknown;
  bets?: PlatformBetBuckets | null;
  matches?: PlatformMatchBuckets<T> | null;
  row?: PbClientMatchRow | null;
}
export interface PlatformSourceOptions<T extends ProjectionSource = ProjectionSource> {
  platform: string;
  pm?: PlatformMatchInput | null;
  raw?: T | null;
  homeGb?: OptionalIdentityId;
  awayGb?: OptionalIdentityId;
  overrideMode?: unknown;
  lockNames?: { home?: unknown; away?: unknown } | null;
}
export type PlatformSourceResult<T extends ProjectionSource = ProjectionSource> = {
  mode: "omit" | "ambiguous";
  source: null;
  inReverse: false;
  omitReason: string;
} | {
  mode: "aligned" | "reversed";
  source: T | SwappedBetSource<T>;
  inReverse: boolean;
  omitReason?: never;
};
export type MatchSideResult = {
  reverse: string[];
  omitted: ProjectionOmission[];
  locked: false;
  lockSource: null;
} | {
  reverse: string[];
  omitted: ProjectionOmission[];
  locked: true;
  homeGb: string;
  awayGb: string;
  lockSource: string;
};
export interface ProjectionStats { locked: number; unlocked: number; omitEvents: number; reanchored: number }

export function normalizeOverrideMode(overrideMode: unknown): OverrideMode | undefined {
  if (overrideMode == null || overrideMode === "")
    return undefined;
  if (typeof overrideMode === "string") {
    const s = overrideMode.trim();
    if (s === "force_aligned" || s === "force_reversed")
      return s;
    return undefined;
  }
  if (typeof overrideMode === "object" && (overrideMode as { mode?: unknown }).mode != null)
    return normalizeOverrideMode((overrideMode as { mode?: unknown }).mode);
  return undefined;
}

export function applyOverride(autoMode: SideMode, overrideMode: unknown): SideMode {
  const ov = normalizeOverrideMode(overrideMode);
  if (ov === "force_reversed")
    return "reversed";
  if (ov === "force_aligned") {
    if (autoMode === "reversed")
      return "reversed";
    if (autoMode === "ambiguous")
      return "ambiguous";
    return "aligned";
  }
  return autoMode;
}

export function betHasOdds(src: unknown): src is ProjectionSource {
  if (!src || typeof src !== "object")
    return false;
  return Boolean(String((src as ProjectionSource).HomeID ?? "").trim() || String((src as ProjectionSource).AwayID ?? "").trim());
}

/**
 * 取某 Map 的原生 Source；PB 主 event 缺盘时回落到 sibling（HomeID/BetID 仍属该腿 event）。
 * @returns {{ raw: object|null, pm: object|null, sourceMatchId: string }}
 */
export function resolveRawSourceForMap<T extends PlatformMatchInput = PlatformMatchInput>({
  platform,
  primarySourceMatchId,
  mapNum,
  bets,
  matches,
  row,
}: RawSourceOptions<T>): { raw: NativeBetSource | null; pm: T | null; sourceMatchId: string } {
  const primarySid = String(primarySourceMatchId ?? "");
  const primaryPm = findPlatformMatch(matches, platform, primarySid);
  const gameCode = getGameCodeForPlatformId(
    platform,
    primaryPm?.SourceGameID ?? primaryPm?.GameID,
  );
  const primaryRaw = rawSourceForMap(platform, primarySid, mapNum, bets, gameCode);
  if (betHasOdds(primaryRaw) || platform !== "PB" || !isComposerPbRotnumCollapse()) {
    return { raw: primaryRaw, pm: primaryPm, sourceMatchId: primarySid };
  }

  const ids = listPbEventIdsForProjection(row, matches)
    .filter(sid => sid && sid !== primarySid);
  for (const sid of ids) {
    const pm = findPlatformMatch(matches, platform, sid);
    if (!pm)
      continue;
    const code = getGameCodeForPlatformId(platform, pm.SourceGameID ?? pm.GameID);
    const raw = rawSourceForMap(platform, sid, mapNum, bets, code);
    if (betHasOdds(raw))
      return { raw, pm, sourceMatchId: sid };
  }
  return { raw: primaryRaw, pm: primaryPm, sourceMatchId: primarySid };
}

export function projectPlatformSource<T extends ProjectionSource = ProjectionSource>({
  platform,
  pm,
  raw,
  homeGb,
  awayGb,
  overrideMode,
  lockNames,
}: PlatformSourceOptions<T>): PlatformSourceResult<T> {
  if (!betHasOdds(raw) || !homeGb || !awayGb) {
    return { mode: "omit", source: null, inReverse: false, omitReason: "no_raw_or_lock" };
  }
  const autoMode = sideModeAgainstLock(platform, pm, homeGb, awayGb, lockNames);
  const ov = normalizeOverrideMode(overrideMode);
  const mode = applyOverride(autoMode, ov);
  if (mode === "ambiguous") {
    return {
      mode: "ambiguous",
      source: null,
      inReverse: false,
      omitReason: autoMode === "ambiguous" && ov === "force_aligned"
        ? "ambiguous_ignore_force_aligned"
        : "ambiguous",
    };
  }
  const needSwap = mode === "reversed";
  const projected = needSwap ? swapBetSource(raw) : { ...raw };
  const expectHome = needSwap ? String(raw.AwayID ?? "") : String(raw.HomeID ?? "");
  const expectAway = needSwap ? String(raw.HomeID ?? "") : String(raw.AwayID ?? "");
  if (String(projected.HomeID ?? "") !== expectHome || String(projected.AwayID ?? "") !== expectAway) {
    return { mode: "omit", source: null, inReverse: false, omitReason: "i1_structure" };
  }
  if (!String(expectHome).trim() || !String(expectAway).trim()) {
    return { mode: "omit", source: null, inReverse: false, omitReason: "missing_ids" };
  }
  return { mode, source: projected, inReverse: needSwap };
}

/** 按赛制层给出的 periods 铺 Bets 行，保留同 Map 的既有行 */
function ensureBetShells(row: ProjectionRow, periods: readonly number[]): void {
  const existing = new Map((row.Bets || []).map(b => [Number(b.Map) || 0, b]));
  row.Bets = periods.map(mapNum => existing.get(mapNum) || { Map: mapNum, Sources: {} });
}

export function projectClientMatchSides(row: ProjectionRow, {
  matches,
  bets,
  existingRow,
  platformOverrides = {},
  forceReanchorOrientation = false,
  stickyOrientation,
}: ProjectionOptions = {}): MatchSideResult {
  const structure = row._periods
    ? { deciderMap: Number(row._deciderMap) || 0, periods: row._periods }
    : resolveRowStructure(row, { matches, bets });
  const deciderMap = structure.deciderMap;
  ensureBetShells(row, structure.periods);

  const lock = resolveOrientationLock(row, matches, existingRow, {
    forceReanchorOrientation,
    stickyOrientation,
  });
  const overrides = platformOverrides[Number(row.ID)]
    || platformOverrides[row.ID!]
    || platformOverrides[String(row.ID)]
    || {};

  if (!lock.locked) {
    row.Reverse = [];
    for (const bet of row.Bets || [])
      bet.Sources = {};
    delete row.SideAlignAmbiguous;
    return { reverse: [], omitted: [], locked: false, lockSource: lock.lockSource };
  }

  const { homeGb, awayGb } = lock;
  /** 锁朝向的队名快照：team-resolver 不可用时，队名兜底的唯一免插件来源 */
  const lockNames = parseTitleTeams(row.Title) || undefined;
  const reverse: string[] = [];
  const omitted: ProjectionOmission[] = [];
  const ambiguous: string[] = [];
  /** 已投影的 Map0 Source：决胜局复用它，中间局仅用于区分 omit 原因 */
  const map0Projected: Record<string, ProjectionSource | undefined> = {};
  /** PM 全场已拷到决胜局：投影结束后从 Map0 剥除 */
  let pmMap0CopiedToDecider = false;

  const orderedBets = [...(row.Bets || [])].sort(
    (a, b) => (Number(a.Map) || 0) - (Number(b.Map) || 0),
  );

  for (const bet of orderedBets) {
    const mapNum = Number(bet.Map) || 0;
    const nextSources: Record<string, ProjectionSource> = {};
    for (const [platform, sourceMatchId] of Object.entries(row.Matchs || {})) {
      /** 决胜局：全场盘语义上即该局盘。Map0 已投影过，直接复用，不再二次 swap */
      const useMap0AsDecider = () => {
        if (mapNum === 0 || mapNum !== deciderMap)
          return false;
        const src = map0Projected[platform];
        if (!betHasOdds(src))
          return false;
        nextSources[platform] = { ...src };
        if (platform === "Polymarket")
          pmMap0CopiedToDecider = true;
        return true;
      };

      const pmPrimary = findPlatformMatch(matches, platform, sourceMatchId);
      if (!pmPrimary) {
        omitted.push({ platform, map: mapNum, reason: "no_pm" });
        continue;
      }
      const { raw, pm: pmForSide } = resolveRawSourceForMap({
        platform,
        primarySourceMatchId: sourceMatchId,
        mapNum,
        bets,
        matches,
        row,
      });

      // 局盘无原生赔率：禁止用 Map0 全场冒充（决胜局除外）
      if (!betHasOdds(raw) && mapNum !== 0) {
        if (useMap0AsDecider())
          continue;
        if (betHasOdds(map0Projected[platform])) {
          omitted.push({ platform, map: mapNum, reason: "no_map0_fallback_on_map_line" });
        }
        else {
          omitted.push({ platform, map: mapNum, reason: "no_native_map_odds" });
        }
        continue;
      }

      const r = projectPlatformSource({
        platform,
        pm: pmForSide || pmPrimary,
        raw,
        homeGb,
        awayGb,
        overrideMode: overrides[platform],
        lockNames,
      });
      if (!r.source) {
        if (r.mode === "ambiguous")
          ambiguous.push(platform);
        if (useMap0AsDecider())
          continue;
        omitted.push({ platform, map: mapNum, reason: r.omitReason || r.mode });
        continue;
      }
      nextSources[platform] = r.source;
      if (mapNum === 0)
        map0Projected[platform] = r.source;
      if (r.inReverse && !reverse.includes(platform))
        reverse.push(platform);
    }
    bet.Sources = nextSources;
    const parts = String(row.Title || "").split(/\s+vs\s+/i);
    if (parts.length >= 2) {
      bet.HomeName = parts[0].trim();
      bet.AwayName = parts.slice(1).join(" vs ").trim();
    }
  }

  if (pmMap0CopiedToDecider && deciderMap > 0) {
    const map0 = (row.Bets || []).find(b => (Number(b.Map) || 0) === 0);
    if (map0?.Sources?.Polymarket)
      delete map0.Sources.Polymarket;
  }

  const platformsWithSources = new Set<string>();
  for (const bet of row.Bets || []) {
    for (const p of Object.keys(bet.Sources || {}))
      platformsWithSources.add(p);
  }
  row.Reverse = reverse.filter(p => platformsWithSources.has(p));
  if (ambiguous.length)
    row.SideAlignAmbiguous = [...new Set(ambiguous)];
  else
    delete row.SideAlignAmbiguous;

  return {
    reverse: row.Reverse as string[],
    omitted,
    locked: true,
    homeGb,
    awayGb,
    lockSource: lock.lockSource,
  };
}

export function projectList(list: readonly ProjectionRow[] | null | undefined, ctx: ProjectionContext): ProjectionStats {
  const existingById = new Map(
    (ctx.existingClientRows || []).map(r => [Number(r.id ?? r.ID), r]),
  );
  const stats = { locked: 0, unlocked: 0, omitEvents: 0, reanchored: 0 };
  for (const row of list || []) {
    const result = projectClientMatchSides(row, {
      ...ctx,
      existingRow: existingById.get(Number(row.ID)),
    });
    row._lockSource = result.lockSource || row._lockAnchor || null;
    row._omitEvents = result.omitted || [];
    if (result.locked)
      stats.locked += 1;
    else
      stats.unlocked += 1;
    stats.omitEvents += result.omitted?.length || 0;
    const src = String(result.lockSource || "");
    if (src.startsWith("reanchor") || src.startsWith("upgrade"))
      stats.reanchored += 1;
  }
  return stats;
}
