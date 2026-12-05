import type { LogSegment, LogSegmentInput } from "./logs.js";
import type { DiagnosticOrderInput, DiagnosticLogInput } from "./rules.js";

export interface PlatformSection<O, L> { provider: unknown; label: unknown; orders: O[]; logs: L[] }
export interface OrderSection<O, L> { key: unknown; label: string; order: O | null; logs: L[] }
export interface DiagnosticAttempt<O, L extends LogSegmentInput> {
  key: unknown;
  order: O | null;
  logs: L[];
  logSegments: LogSegment<L>[];
  side: "Home" | "Away";
}
export interface DiagnosticLeg<O, L extends LogSegmentInput> {
  key: string;
  legIndex: number;
  side: "Home" | "Away";
  label: string;
  provider: unknown;
  attempts: DiagnosticAttempt<O, L>[];
}
export function buildPlatformSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined): PlatformSection<O, L>[];
export function buildOrderSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined): OrderSection<O, L>[];
export function sideDisplayLabel(side: unknown): "主队" | "客队" | "未知";
export function buildLegSections<O extends DiagnosticOrderInput, L extends DiagnosticLogInput>(orders: readonly O[] | null | undefined, logs: readonly L[] | null | undefined, meta?: { groupLabel?: unknown; linkType?: unknown }): DiagnosticLeg<O, L>[];
