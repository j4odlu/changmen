/** Types for the stable JS diagnostics entry; raw observation payloads retain their identity. */
export interface ProcessMemorySnapshot {
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
  arrayBuffersMb: number;
  nonHeapMb: number;
  heapLimitMb: number;
  mallocedMb: number;
  peakMallocedMb: number;
  nativeContextCount: number;
  detachedContextCount: number;
}

export interface ForwardMemoryObservation {
  enabled: boolean;
  platforms: string[];
  platformStats?: Record<string, {
    active?: number;
    totalConnections?: number;
    [key: string]: unknown;
  }>;
}

export interface MemoryDiagSnapshot {
  at: number;
  uptimeSec: number;
  pid: number;
  embeddedMatcher: boolean;
  memory: ProcessMemorySnapshot;
  approxHeapDataMb: number;
  collector: unknown;
  dbCache: unknown;
  rdsWrite: unknown;
  getMatchsOutbound: unknown;
  wsForward: ForwardMemoryObservation & {
    /** Raw JavaScript addition is retained for legacy string counters. */
    activeTotal: number | string;
    totalConnectionsEver: number | string;
  };
  matcherLoop: unknown;
  matcherRdsCache: unknown;
  esportApi: {
    counter: number;
    lastAction: string;
    lastDelayMs: number;
    topByCount: { action: string; count: number; maxMs: number; avgMs: number }[];
  };
}

export function getProcessMemorySnapshot(): ProcessMemorySnapshot;
export function buildMemoryDiagSnapshot(): Promise<MemoryDiagSnapshot>;
export function writeHeapSnapshotFile(dir?: string): string;
