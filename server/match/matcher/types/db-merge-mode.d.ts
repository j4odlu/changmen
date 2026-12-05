/** Existing pure team-mapping ports; implementations remain in @changmen/db. */
declare module "@changmen/db" {
  export function isPlatformMatchRowFullyIdMapped(
    row: import("./merge-mode.ts").MergeModePlatformRow,
    teamMaps: import("./merge-mode.ts").MergeModeTeamMaps,
  ): boolean;
  export function resolvePlatformMatchTeamId(
    row: import("./merge-mode.ts").MergeModePlatformRow,
    side: "home" | "away",
    gameCodeHint?: string | null,
  ): string;
}
