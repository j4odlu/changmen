import { getMatcherLoopState, runMatcherOnce, startMatcherLoop, stopMatcherLoop } from "../loop.ts";
import type { MatchMergeResult } from "../ops/match_merge_once.ts";
import type { MatcherLoopState, StartMatcherLoopResult, StopMatcherLoopResult } from "../types/matcher-loop.ts";
const run: Promise<MatchMergeResult> = runMatcherOnce();
const start: Promise<StartMatcherLoopResult> = startMatcherLoop({ exitOnFatal: true });
const stop: StopMatcherLoopResult = stopMatcherLoop();
const state: MatcherLoopState = getMatcherLoopState();
async function inspectStart() {
  const result = await start;
  const pid: number = result.pid;
  if (result.ok) {
    const interval: number = result.intervalMs;
    // @ts-expect-error Starts expose no timer handle.
    result.timer;
    void interval;
  } else {
    const duplicate: true = result.alreadyRunning;
    // @ts-expect-error Duplicate starts install no new interval.
    result.intervalMs;
    void duplicate;
  }
  void pid;
}
// @ts-expect-error Fatal policy is a boolean option.
startMatcherLoop({ exitOnFatal: "yes" });
// @ts-expect-error Cadence comes from configuration, not start options.
startMatcherLoop({ intervalMs: 1000 });
// @ts-expect-error Manual runs accept no write policy override.
runMatcherOnce({ write: false });
// @ts-expect-error Stop accepts no cancellation policy.
stopMatcherLoop({ cancelInFlight: true });
// @ts-expect-error A stopped loop exposes a null PID.
const alwaysPid: number = state.pid;
void [run, stop, state, inspectStart, alwaysPid];
