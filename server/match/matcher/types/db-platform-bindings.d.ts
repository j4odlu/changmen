/** Existing DB write boundary; implementation and SQL remain owned by @changmen/db. */
declare module "@changmen/db" {
  export interface PlatformMatchBindingWriteResult {
    updated: boolean;
    skipped: boolean;
    conflict: boolean;
  }
  export function setPlatformMatchId(
    platform: string,
    sourceMatchId: string,
    matchId: number,
    options?: { onlyIfNull?: boolean; force?: boolean },
  ): Promise<PlatformMatchBindingWriteResult>;
}
