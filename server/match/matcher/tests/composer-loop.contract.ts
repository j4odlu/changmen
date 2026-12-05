import { runComposerOnce, startComposerLoop } from "../compose/loop.ts";
import type { ComposeOnceResult } from "../types/compose-once.ts";
import type { StartComposerLoopResult } from "../types/composer-loop.ts";
import { archiveStaleClientMatchRows, formatArchiveCounts } from "@changmen/db";
const pending: Promise<ComposeOnceResult> = runComposerOnce();
const started: Promise<StartComposerLoopResult> = startComposerLoop();
async function checkResult() {
  const state = await started;
  if (state.ok) {
    const interval: number = state.intervalMs;
    const timer: ReturnType<typeof setInterval> = state.timer;
    void [interval, timer];
  } else {
    const duplicate: true = state.alreadyRunning;
    // @ts-expect-error Duplicate starts return no new interval handle.
    state.timer;
    void duplicate;
  }
  const archive = await archiveStaleClientMatchRows();
  const text: string = formatArchiveCounts(archive.rds);
  void text;
}
// @ts-expect-error The scheduler has no per-run write override; config controls it.
runComposerOnce({ write: true });
// @ts-expect-error The loop has no stop/exit policy option.
startComposerLoop({ exitOnFatal: true });
// @ts-expect-error Count formatting expects all known archive counters.
formatArchiveCounts({ client_matches: 7 });
void [pending, checkResult];
