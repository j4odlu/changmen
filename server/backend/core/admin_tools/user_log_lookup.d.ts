/** Read-only diagnostic boundary; does not pull the JS query implementation into account compilation. */
export {
  ARB_LINK_MIN, DEFAULT_LOG_PADDING_MS, linkTypeLabel, groupMetaLabel,
  computeLogWindow, filterRelevantLogs,
} from "./user_log_lookup/rules.js";
export {
  parseLogData, classifyLogTitle, extractLogProvider, extractLogOrderId,
  extractLogTarget, extractLogAccountLabel, buildLogSegments, summarizeUserLog,
} from "./user_log_lookup/logs.js";
export { buildPlatformSections, buildOrderSections, sideDisplayLabel, buildLegSections } from "./user_log_lookup/sections.js";

export interface OrderLogLookupOptions extends Record<string, unknown> {
  userId?: unknown;
  userName?: unknown;
  link?: unknown;
  orderId?: unknown;
  executionId?: unknown;
  attemptId?: unknown;
  eventId?: unknown;
  preferDirect?: unknown;
}
export interface OrderLogLookupResult extends Record<string, unknown> { ok: boolean; error?: string }
export declare function lookupOrderLogs(opts: OrderLogLookupOptions): Promise<OrderLogLookupResult>;
export declare function toAdminOrderLogPayload(result: OrderLogLookupResult): OrderLogLookupResult;
export declare function formatLookupReport(result: OrderLogLookupResult): string;
export declare function formatCnTime(ts: unknown): string;
