import { getEmbeddedMatcherState, getManagedMatcherPid, isManagedByServer, startMatcherProcess, stopMatcherProcess } from "../ui/matcher_process.ts";
import type { MatcherLoopState } from "../types/matcher-loop.ts";
import type { StartMatcherProcessResult, StopMatcherProcessResult } from "../types/matcher-process.ts";
const start: Promise<StartMatcherProcessResult> = startMatcherProcess();
const stop: Promise<StopMatcherProcessResult> = stopMatcherProcess();
const state: MatcherLoopState = getEmbeddedMatcherState();
const managed: boolean = isManagedByServer();
const pid: number | null = getManagedMatcherPid();
async function inspectResults() {
  const started = await start;
  if (started.ok) {
    const source: "embedded" = started.source;
    const currentPid: number | null = started.pid;
    void [source, currentPid];
  } else if ("error" in started) {
    const error: string = started.error;
    void error;
  } else {
    const duplicate: true = started.alreadyRunning;
    void duplicate;
  }
  const stopped = await stop;
  if (stopped.ok) {
    const didStop: boolean = stopped.stopped;
    const source: "embedded" = stopped.source;
    void [didStop, source];
  } else {
    const error: string = stopped.error;
    // @ts-expect-error Refused stops expose no stop result.
    stopped.stopped;
    void error;
  }
}
// @ts-expect-error The controller exposes no fatal-policy override.
startMatcherProcess({ exitOnFatal: true });
// @ts-expect-error Remote processes cannot be selected for termination.
stopMatcherProcess({ pid: 123 });
// @ts-expect-error A stopped controller returns a null PID.
const alwaysPid: number = getManagedMatcherPid();
void [state, managed, pid, alwaysPid, inspectResults];
