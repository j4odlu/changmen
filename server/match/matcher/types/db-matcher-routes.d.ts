/** Existing diagnostic read; SQL stays in @changmen/db. */
declare module "@changmen/db" {
  export function fetchPlatformMatchesDebugRows(): Promise<readonly import("./matcher-api-routes.ts").MatcherDebugRow[] | null>;
}
