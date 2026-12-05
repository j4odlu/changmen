import type * as entry from "../shared/memory_diag.js";
import * as native from "./memory_diagnostics.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const memory: entry.ProcessMemorySnapshot = native.getProcessMemorySnapshot();
const report: entry.MemoryDiagSnapshot = await native.buildMemoryDiagSnapshot();
const rss: number = memory.rssMb;
const pid: number = report.pid;
const matcher: boolean = report.embeddedMatcher;
const counter: number | string = report.wsForward.activeTotal;
const count: number | undefined = report.esportApi.topByCount[0]?.count;
const raw: unknown = report.collector;
const defaultPath: string = native.writeHeapSnapshotFile();
const explicitPath: string = native.writeHeapSnapshotFile("/synthetic");
// @ts-expect-error The heap destination is a path string.
native.writeHeapSnapshotFile(42);
// @ts-expect-error Snapshot construction is asynchronous.
const immediate: entry.MemoryDiagSnapshot = native.buildMemoryDiagSnapshot();
// @ts-expect-error Passthrough collector data needs narrowing before property access.
const unreviewed = report.collector.approxJsonBytes;
// @ts-expect-error Raw counter aggregation can preserve a legacy string.
const numericOnly: number = report.wsForward.activeTotal;
void [boundary, reverse, rss, pid, matcher, counter, count, raw, defaultPath, explicitPath, immediate, unreviewed, numericOnly];
