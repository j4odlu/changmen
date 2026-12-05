// Diagnostics-facing supplement to the existing collector-only JS facade types.
// This describes the already exported read-only queue observation function.
declare module "@changmen/db" {
  export interface RdsWriteQueueStats {
    pending: number;
    active: number;
    activeKeys: number;
    dropped: number;
    droppedByLabel: Record<string, number>;
    coalesced: number;
    max: number;
    concurrency: number;
  }
  export function getRdsWriteQueueStats(): RdsWriteQueueStats;
}
