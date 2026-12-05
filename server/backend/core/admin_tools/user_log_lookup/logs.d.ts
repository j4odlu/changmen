export type UserLogKind = "check" | "bet" | "reject" | "makeup_queue" | "makeup_cancel" | "other";
export interface UserLogAccountLabel { provider: string; platformName: string; playerName: string; label: string }
export interface LogSegmentInput {
  id?: unknown; createAt?: unknown; kind?: unknown; title?: unknown;
  accountLabel?: unknown; provider?: unknown; loseOrder?: unknown;
}
export interface LogSegment<T extends LogSegmentInput> {
  key: string; accountLabel: unknown; provider: unknown; isMakeUp: boolean; logs: T[];
}
export interface UserLogSummary {
  id: unknown; createAt: number; title: string; kind: UserLogKind; provider: string | null;
  orderId: string | null; target: string | null; accountLabel: string | null; loseOrder: boolean;
  match: unknown; bet: unknown; item: null; odds: number | null; newOdds: number | null;
  betMoney: number | null; planBetMoney: number | null; stakeExchange: number | null; stakeRate: number | null;
  stakeCurrency: unknown; itemId: unknown; matchId: unknown; betId: unknown; success: boolean | null;
  message: unknown; checkError: unknown; requestAmount: number | null; requestOdds: number | null;
  related: boolean; relationScore: number; relationReason: string; matchedOrderId: null;
  linkId: number | null; attemptType: unknown; failedLegOdds: number | null; failedPlatformLabel: unknown;
  placedAt: number | null; observedAt: number | null; rejectDelayMs: number | null;
  settlement: unknown; observedStatus: unknown; rejectReason: unknown; summary: string;
}
export function parseLogData(raw: unknown): unknown;
export function classifyLogTitle(title: unknown): UserLogKind;
export function extractLogProvider(title: unknown, parsed: unknown, kind: unknown): string | null;
export function extractLogOrderId(title: unknown, parsed: unknown, kind: unknown): string | null;
export function extractLogTarget(parsed: unknown, kind: unknown, summary: unknown): string | null;
export function extractLogAccountLabel(title: unknown): UserLogAccountLabel | null;
export function buildLogSegments<T extends LogSegmentInput>(logs: readonly T[] | null | undefined): LogSegment<T>[];
export function summarizeUserLog(row: unknown): UserLogSummary;
