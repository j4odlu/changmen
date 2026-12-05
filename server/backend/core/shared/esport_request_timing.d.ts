/** Types for the stable JS entry used by the compiled API router. */
export interface EsportSlowRequest {
  action: string;
  durationMs: number;
  at: number;
}

export interface EsportActionTiming {
  action: string;
  count: number;
  avgMs: number;
  maxMs: number;
  lastMs: number;
  lastAt: number;
}

export interface EsportRequestTimingSnapshot {
  counter: number;
  lastDelayMs: number;
  lastAction: string;
  lastAt: number;
  slowRecent: EsportSlowRequest[];
  byAction: EsportActionTiming[];
}

export function recordEsportRequest(action: unknown, durationMs: number): void;
export function getEsportRequestTimingSnapshot(): EsportRequestTimingSnapshot;
/** @internal test helper */
export function resetEsportRequestTimingForTest(): void;
