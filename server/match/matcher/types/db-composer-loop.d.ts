/** Existing DB maintenance ports; scheduling owns cadence, @changmen/db owns SQL. */
declare module "@changmen/db" {
  export function pruneMatchesOlderThanCollectPast(): Promise<import("./composer-loop.ts").ComposerPastPruneResult>;
  export function archiveStaleClientMatchRows(): Promise<import("./composer-loop.ts").ComposerArchiveResult>;
  export function formatArchiveCounts(counts: import("./composer-loop.ts").ArchiveCounts): string;
}
