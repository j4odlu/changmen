/** Narrow existing lifecycle write boundary; implementation and SQL stay in @changmen/db. */
declare module "@changmen/db" {
  export function writeClientMatchesAsync(payload: import("./composer-write.ts").ComposerWriteTransaction): Promise<void>;
}
