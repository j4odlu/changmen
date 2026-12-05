/** Logging view of the existing optional team summary; no runtime validation. */
export interface MatcherTeamSummary {
  registered?: number;
  scanned?: number;
}
export interface StartMatcherLoopOptions {
  exitOnFatal?: boolean;
}
export type StartMatcherLoopResult = {
  ok: false;
  alreadyRunning: true;
  pid: number;
} | {
  ok: true;
  pid: number;
  intervalMs: number;
};
export interface StopMatcherLoopResult {
  ok: true;
  stopped: boolean;
  pid: number;
}
export interface MatcherLoopState {
  running: boolean;
  pid: number | null;
  intervalMs: number;
}
