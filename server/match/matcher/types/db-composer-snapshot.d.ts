/** Existing composer read boundaries; runtime implementations and SQL remain in @changmen/db. */
declare module "@changmen/db" {
  export function initLastWrittenIds(): Promise<void>;
  export function isMatcherStoreReady(): boolean;
  export function fetchClientMatchesAll(options: { snapshot: true }): Promise<import("./snapshot-cache.ts").ClientMatchSnapshot | null>;
  export function fetchAllPlatformMatchBindings(): Promise<import("./composer-snapshot.ts").ComposerSnapshotBindings>;
  export function fetchClientMatchPlatformOverrides(): Promise<import("./composer-snapshot.ts").ComposerPlatformOverrides>;
  export function syncCanonicalTeamNamesFromOb(): Promise<import("./composer-snapshot.ts").CanonicalNameSyncResult>;
}
