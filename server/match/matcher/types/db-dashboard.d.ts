/** Existing dashboard read ports. SQL and lifecycle decisions remain in @changmen/db. */
declare module "@changmen/db" {
  export function fetchClientMatchesAll(): Promise<readonly import("./dashboard.ts").DashboardClientRow[] | null>;
  export function fetchClientMatchesForAlign(): Promise<readonly import("./dashboard.ts").DashboardClientRow[] | null>;
  export function fetchClientMatchesHiddenCount(): Promise<number>;
  export function fetchPlatformPmSports(ids: string[]): Promise<Map<string, import("./ui-helpers.ts").MatcherPmStatusSnapshot>>;
  export function fetchLatestClientMatchBuiltAt(): Promise<number | null>;
  export function fetchPlatformMatchesForHiddenClientMatches(rows: readonly import("./dashboard.ts").DashboardClientRow[]): Promise<readonly import("./dashboard.ts").DashboardHiddenVenue[] | null>;
  export function loadTeamMapsForMatcher(rows: readonly import("./dashboard.ts").DashboardPlatformRow[]): Promise<import("./merge-mode.ts").MergeModeTeamMaps>;
}
