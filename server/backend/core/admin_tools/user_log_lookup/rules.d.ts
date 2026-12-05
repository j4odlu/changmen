import type { LogSegmentInput } from "./logs.js";

/** Raw diagnostic order fields; these rules convert values at their existing use sites. */
export interface DiagnosticOrderInput {
  create_at?: unknown;
  createAt?: unknown;
  link?: unknown;
  orderId?: unknown;
  provider?: unknown;
  match?: unknown;
  bet?: unknown;
  item?: unknown;
  odds?: unknown;
  betMoney?: unknown;
}
export interface DiagnosticLogInput extends LogSegmentInput {
  orderId?: unknown;
  matchedOrderId?: unknown;
  linkId?: unknown;
  match?: unknown;
  bet?: unknown;
  item?: unknown;
  odds?: unknown;
  betMoney?: unknown;
  target?: unknown;
  summary?: unknown;
}
export type RelatedDiagnosticLog<L> = Omit<L, "related" | "relationScore" | "relationReason" | "matchedOrderId"> & {
  related: boolean;
  relationScore?: number;
  relationReason: string;
  matchedOrderId?: unknown;
};
export const ARB_LINK_MIN: 1000000000000;
export const DEFAULT_LOG_PADDING_MS: 180000;
export function linkTypeLabel(link: unknown): "未知" | "OB单边" | "手动" | "单边" | "套利" | "hash";
export function groupMetaLabel(link: unknown, orderCount: number): string;
export function computeLogWindow(orders: readonly DiagnosticOrderInput[] | null | undefined, paddingMs?: unknown): { fromMs: number; toMs: number } | null;
export function filterRelevantLogs<L extends DiagnosticLogInput>(orders: readonly DiagnosticOrderInput[] | null | undefined, logs: readonly L[] | null | undefined): { relevant: RelatedDiagnosticLog<L>[]; unrelated: RelatedDiagnosticLog<L>[] };
