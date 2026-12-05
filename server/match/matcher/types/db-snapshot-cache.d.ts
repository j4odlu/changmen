/** Existing DB snapshot read boundaries; runtime readers and SQL stay in @changmen/db. */
declare module "@changmen/db" {
  export function fetchPlatformCollectorMeta(): Promise<import("./snapshot-cache.ts").PlatformCollectorMeta | null>;
  export function fetchPlatformMatches(options?: { strict?: boolean }): Promise<import("./snapshot-cache.ts").PlatformMatchesSnapshot>;
  export function fetchPlatformBets(options?: { strict?: boolean }): Promise<import("./snapshot-cache.ts").SnapshotObject>;
  export function fetchLiveTimers(options?: { strict?: boolean }): Promise<import("./snapshot-cache.ts").SnapshotObject>;
}
declare module "@changmen/db/client_match_snapshot.js" {
  export function loadClientMatchSnapshot(): Promise<import("./snapshot-cache.ts").ClientMatchSnapshot | null>;
  export function invalidateClientMatchSnapshot(): void;
}
