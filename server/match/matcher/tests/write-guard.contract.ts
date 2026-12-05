import type { ComposerWriteOptions, ComposerWriteResult } from "../lib/write_guard.ts";
import { assertComposerMayWrite, isForceWriteEnabled, withMatcherWriteLock } from "../lib/write_guard.ts";

const opts: ComposerWriteOptions = { skipMatcherHeartbeat: true } as const;
const result: ComposerWriteResult = assertComposerMayWrite(opts);
if (!result.ok) {
  const reason: string = result.reason;
  const pid: number | undefined = result.heartbeat?.pid;
  void [reason, pid];
} else {
  // @ts-expect-error Successful guards do not expose a failure reason.
  void result.reason;
}
const force: boolean = isForceWriteEnabled();
const sync: Promise<number> = withMatcherWriteLock(() => 7);
const asyncValue: Promise<{ readonly revision: 7 }> = withMatcherWriteLock(async () => ({ revision: 7 } as const));
const noValue: Promise<void> = withMatcherWriteLock(() => {});
const nested: Promise<string> = withMatcherWriteLock(() => Promise.resolve(Promise.resolve("value")));
// @ts-expect-error Callers supply callbacks, not already-started writes.
withMatcherWriteLock(Promise.resolve(7));
// @ts-expect-error Numeric return types remain numeric after awaiting.
const wrong: Promise<string> = withMatcherWriteLock(() => 7);
// @ts-expect-error The writer option is a boolean domain flag.
assertComposerMayWrite({ skipMatcherHeartbeat: "1" });
// @ts-expect-error Null is not a writer options object.
assertComposerMayWrite(null);
void [force, sync, asyncValue, noValue, nested, wrong];
