export interface MergeModeClientMatch {
  readonly matchs?: Readonly<Record<string, unknown>> | null;
  readonly home_gb_team_id?: unknown;
  readonly away_gb_team_id?: unknown;
}
export interface MergeModePlatformRow {
  readonly platform: string;
  readonly source_match_id?: unknown;
  readonly home?: unknown;
  readonly away?: unknown;
  readonly home_id?: unknown;
  readonly away_id?: unknown;
  readonly source_game_id?: unknown;
  readonly game?: { readonly code?: string } | null;
  readonly teams?: unknown;
}
export type MergeModePlatformRows = Readonly<Record<string, readonly MergeModePlatformRow[] | null | undefined>>;
export type MergeModeTeamMaps = Readonly<Record<string, { readonly gb_team_id?: unknown } | null | undefined>>;
export interface ClientMatchMergeMode {
  mode: "id" | "name" | "unknown";
  label: "平台 ID" | "队名" | "未知";
  platforms: number;
  refPlat: string | null;
}
export type EnrichedMergeModeClientMatch<T extends MergeModeClientMatch> = Omit<T, "merge_mode"> & {
  merge_mode: ClientMatchMergeMode;
};
