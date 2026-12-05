import type * as entry from "../integrations/polymarket/pm_market_observability.js";
import * as native from "../integrations/polymarket/pm_market_diagnostics.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const report: entry.PmMarketObservabilitySnapshot = await native.buildPmMarketObservabilitySnapshot({ timeoutMs: "700" });
const status: "ok" | "degraded" = report.status;
const timeout: number = report.timeoutMs;
const source: "process" | "local" | "public" | "local-failed" | "public-failed" = report.hub.source;
const raw: unknown = report.hub.selected;
const outcome: boolean | null = report.upstream.clob.book.ok;
const failed: string[] = report.summary.failedChecks;
const enabled: boolean = report.summary.bookProbeEnabled;
native.buildPmMarketObservabilitySnapshot();
native.buildPmMarketObservabilitySnapshot({ timeoutMs: null });
// @ts-expect-error Snapshot construction awaits asynchronous probes.
const immediate: entry.PmMarketObservabilitySnapshot = native.buildPmMarketObservabilitySnapshot();
// @ts-expect-error Options cannot be null.
native.buildPmMarketObservabilitySnapshot(null);
// @ts-expect-error Raw upstream time fields require narrowing.
const serverTime: number = report.upstream.clob.time.serverTime;
// @ts-expect-error The default book probe has a nullable outcome when skipped.
const alwaysRun: boolean = report.upstream.clob.book.ok;
void [boundary, reverse, status, timeout, source, raw, outcome, failed, enabled, immediate, serverTime, alwaysRun];
