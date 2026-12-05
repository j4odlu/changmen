/** Console detail fields consumed by the existing matcher API logging helpers. */
export interface MatcherApiLogResult {
  readonly logLines?: readonly unknown[] | null;
  readonly summary?: unknown;
  readonly detail?: unknown;
  readonly matchMerge?: { readonly matchCount?: unknown } | null;
  readonly rebuild?: { readonly matchCount?: unknown } | null;
}

/** Status presentation reads these fields only; it does not infer match lifecycle. */
export interface MatcherPmStatusSnapshot {
  readonly status?: unknown;
  readonly ended?: unknown;
  readonly live?: unknown;
  readonly period?: unknown;
  readonly currentMap?: unknown;
  readonly bo?: unknown;
  readonly scoreRaw?: unknown;
  readonly mapScore?: { readonly home: number; readonly away: number } | null;
  readonly elapsed?: unknown;
}

export interface MatcherPmStatusDisplay {
  label: string;
  kind: "pending" | "live" | "finished" | "postponed" | "canceled" | "suspended" | "delayed" | "forfeit" | "notnecessary" | "unknown";
}
