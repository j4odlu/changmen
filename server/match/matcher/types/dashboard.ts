import type { LifecycleClientRow } from "../lib/match_lifecycle.ts";
import type { MatcherUiGame } from "../lib/game_ui.ts";
import type { PlatformMatchBuckets, PlatformMatchInput } from "../compose/normalize/types.ts";
import type { MatcherPmStatusDisplay, MatcherPmStatusSnapshot } from "./ui-helpers.ts";
import type { MergeModeTeamMaps, ClientMatchMergeMode } from "./merge-mode.ts";

/** Stored fields consumed by presentation; extra properties survive shallow spreads. */
export interface DashboardClientRow extends LifecycleClientRow {
  readonly title?: unknown;
  readonly start_time?: unknown;
  readonly game?: string | { readonly code?: string } | null;
  readonly pm_sport?: MatcherPmStatusSnapshot | null;
  readonly home_gb_team_id?: unknown;
  readonly away_gb_team_id?: unknown;
}
export interface DashboardPlatformRow {
  readonly platform: string;
  readonly source_match_id?: unknown;
  readonly source_game_id?: unknown;
  readonly start_time?: unknown;
  readonly home?: unknown;
  readonly away?: unknown;
  readonly home_id?: unknown;
  readonly away_id?: unknown;
  readonly match_id?: unknown;
  readonly bound_client_match_id?: unknown;
  readonly ended_client_match_id?: unknown;
  readonly bo?: number;
  readonly synced_at?: unknown;
  readonly rot_num?: string;
  readonly is_live?: boolean | null;
  readonly game?: MatcherUiGame | null;
  readonly teams?: unknown;
  readonly pm_sport?: MatcherPmStatusSnapshot | null;
  readonly pm_match_status?: MatcherPmStatusDisplay | null;
}
export interface DashboardRawMatch extends PlatformMatchInput {
  readonly bo?: unknown;
  readonly source_match_id?: unknown;
  readonly source_game_id?: unknown;
  readonly start_time?: unknown;
  readonly savedAt?: unknown;
  readonly synced_at?: unknown;
  readonly Teams?: unknown;
  readonly teams?: unknown;
}
export type DashboardRawBuckets = PlatformMatchBuckets<DashboardRawMatch>;
export type DashboardNormalizedBuckets = Readonly<Record<string, Readonly<Record<string, DashboardRawMatch>>>>;
export type DashboardPlatforms<T extends DashboardPlatformRow = DashboardPlatformRow> = Readonly<Record<string, readonly T[]>>;
export type DashboardPmStates = ReadonlyMap<string, MatcherPmStatusSnapshot | null | undefined>;
export type NormalizedDashboardRow<T> = Omit<T, "start_time"> & { start_time: number };
export type DashboardClientWithPm<T extends DashboardClientRow> = NormalizedDashboardRow<T> & { pm_match_status: MatcherPmStatusDisplay | null };
export interface DashboardRecommendation<T extends DashboardPlatformRow = DashboardPlatformRow> {
  game: MatcherUiGame;
  t1: string;
  t2: string;
  platforms: string[];
  startTime: number;
  timeDiffMs: number;
  confidence: number;
  matches: T[];
}
export interface DashboardSummaryInput {
  readonly platforms?: DashboardPlatforms | null;
  readonly clientMatches?: readonly DashboardClientRow[] | null;
  readonly recommendations?: readonly { readonly matches?: readonly DashboardPlatformRow[] | null }[] | null;
}
export interface DashboardSummaryBucket { total: number; linked: number; unmatched: number; inRecommendation: number }
export interface DashboardLinkedSample { platform: string; source_match_id: unknown; client_match_id: number; home: unknown; away: unknown }
export interface DashboardUnmatchedSample { platform: string; source_match_id: unknown; home: unknown; away: unknown; inRecommendation: boolean }
export interface DashboardSummary {
  platformMatches: number;
  clientMatches: number;
  visibleClientMatches: number;
  recommendations: number;
  linkedPlatformMatches: number;
  unmatchedPlatformMatches: number;
  inRecommendation: number;
  byPlatform: Record<string, DashboardSummaryBucket>;
  samples: { unmatched: DashboardUnmatchedSample[]; linked: DashboardLinkedSample[] };
}
export interface DashboardRayDetail { rayMatchId: string; clientMatchId: unknown; title: unknown; startTime: number; detailsAvailable: boolean }
export interface DashboardReadSnapshot { clientRows: readonly DashboardClientRow[]; matchesRaw: DashboardRawBuckets }
export type DashboardEnrichedSource = NormalizedDashboardRow<DashboardPlatformRow> & { game: MatcherUiGame | null; rec: { confidence: number; partners: string[] } | null };
export type DashboardEnrichedClient = DashboardClientWithPm<DashboardClientRow> & { merge_mode: ClientMatchMergeMode };
export interface MatcherDashboard {
  platforms: Record<string, DashboardEnrichedSource[]>;
  clientMatches: DashboardEnrichedClient[];
  rayRiskMatches: DashboardRayDetail[];
  hiddenClientMatches: never[];
  hiddenClientMatchCount: number;
  recommendations: DashboardRecommendation[];
  teamMaps: MergeModeTeamMaps;
  updatedAt: number;
  debug: DashboardSummary;
}
export interface DashboardDateRange { startFrom?: unknown; startTo?: unknown }
export interface DashboardHiddenVenue extends DashboardRawMatch { readonly platform?: unknown; readonly bo?: unknown }
