/** Raw RAY facts are inspected by the existing runtime guards before anomaly classification. */
export interface RayNativeTeam {
  readonly team_id?: unknown;
  readonly pos?: unknown;
}
export interface RayNativeOdd {
  readonly group_name?: unknown;
  readonly match_stage?: unknown;
  readonly odds_group_id?: unknown;
  readonly odds_id?: unknown;
  readonly team_id?: unknown;
  readonly status?: unknown;
  readonly win?: unknown;
}
export interface RayNativePayload {
  readonly id?: unknown;
  readonly status?: unknown;
  readonly round?: unknown;
  readonly start_time?: unknown;
  readonly team?: (RayNativeTeam | null | undefined)[] | null;
  readonly odds?: (RayNativeOdd | null | undefined)[] | null;
}
/** Both public match rows and stored DB rows use the same sticky identity propagation. */
export interface RayGuardMatchRow {
  readonly ID?: unknown;
  readonly id?: unknown;
  readonly Matchs?: Readonly<Record<string, unknown>> | null;
  readonly matchs?: Readonly<Record<string, unknown>> | null;
}
export interface RayGuardFilterOptions {
  persist?: boolean;
}
