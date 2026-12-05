import type { HeartbeatSnapshot, HeartbeatWriteInput } from "../lib/heartbeat.ts";
import {
  isMatcherRunning, isPanelProcessHeartbeat, isPidAlive, readMatcherHeartbeat,
  sanitizeMatcherHeartbeat, sanitizeComposerHeartbeat, writeMatcherHeartbeat,
  writeComposerHeartbeat,
} from "@changmen/matcher/lib/heartbeat.js";

const input: HeartbeatWriteInput = { matchCount: null, intervalMs: 30000, builtAt: "build", pid: 1 };
writeMatcherHeartbeat(input);
writeComposerHeartbeat({ ...input, wrote: "truthy legacy flag" });
const read: HeartbeatSnapshot | null = readMatcherHeartbeat();
const running: boolean = isMatcherRunning(read, 1000);
const alive: boolean = isPidAlive(undefined);
const panel: false = isPanelProcessHeartbeat();
const original = { pid: 0, lastRun: 1000, metadata: { revision: 1 } } as const;
const matcher = sanitizeMatcherHeartbeat(original);
const composer = sanitizeComposerHeartbeat(original);
const revision: 1 | undefined = matcher?.metadata.revision;
const composerRevision: 1 | undefined = composer?.metadata.revision;
sanitizeMatcherHeartbeat(null);
sanitizeMatcherHeartbeat(undefined);
sanitizeComposerHeartbeat();
sanitizeComposerHeartbeat(undefined);
// @ts-expect-error Reading the file cannot manufacture caller-selected metadata.
sanitizeComposerHeartbeat<typeof original>();
// @ts-expect-error Heartbeat writes require an options object.
writeMatcherHeartbeat();
// @ts-expect-error Writer count is a numeric domain value.
writeComposerHeartbeat({ matchCount: "3" });
// @ts-expect-error Liveness timestamps are numeric.
isMatcherRunning({ lastRun: "1000" });
// @ts-expect-error Native PID probes accept numeric process IDs.
isPidAlive("99");
// @ts-expect-error Heartbeat views cannot mutate the stored input fields.
if (read) read.pid = 7;
void [running, alive, panel, revision, composerRevision];
