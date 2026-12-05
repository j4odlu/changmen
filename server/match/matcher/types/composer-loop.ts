export interface ArchiveCounts {
  platform_matches: number;
  platform_bets: number;
  live_timers: number;
  client_matches: number;
}
export interface ComposerArchiveResult {
  cutoff: number;
  scope: string;
  rds: ArchiveCounts;
}
/** Existing prune result fields used by scheduling; no new scheduling policy. */
export interface ComposerPastPruneResult {
  cutoff: number;
  platform?: { deleted?: number } | null;
  client?: { ended?: number } | null;
}
export type StartComposerLoopResult = {
  ok: false;
  alreadyRunning: true;
} | {
  ok: true;
  pid: number;
  timer: ReturnType<typeof setInterval>;
  intervalMs: number;
};
