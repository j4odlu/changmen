import type { DiagnosticOrderInput, DiagnosticLogInput } from "./rules.js";
import type { PlatformSection, OrderSection, DiagnosticLeg } from "./sections.js";
export interface ObservationEventInput { occurredAt?: unknown }
export interface ObservationQuery { status: unknown; events: readonly ObservationEventInput[] }
export interface ObservationSummary { mode: "shadow"; issues: string[]; attempts: unknown[]; queues?: unknown[] }

export interface RawOrderMetadata extends Record<string, unknown> {
  pfSide?: unknown; PfSide?: unknown; pmSide?: unknown; PmSide?: unknown;
  pmSellProceeds?: unknown; PmSellProceeds?: unknown; pfSellProceeds?: unknown; PfSellProceeds?: unknown;
  positionEvents?: unknown; pmShares?: unknown;
}
export interface DiagnosticOrderRow extends Record<string, unknown> {
  order_id?: unknown; link?: unknown; provider?: unknown; player_id?: unknown;
  match?: unknown; bet?: unknown; item?: unknown; odds?: unknown; bet_money?: unknown;
  money?: unknown; status?: unknown; create_at?: unknown; raw?: RawOrderMetadata | null;
}
export interface PositionSellEvent {
  id: string; at?: number; shares?: number; price?: number; proceeds?: number; pnl?: number;
  origin?: "changmen" | "external"; status?: string;
}
export interface NormalizedOrderRow extends DiagnosticOrderInput {
  orderId: string; link: number; provider: unknown; playerId: unknown; match: unknown; bet: unknown; item: unknown;
  odds: number; betMoney: number; money: number; status: unknown; createAt: number;
  pfSide: "buy" | "sell" | undefined; pmSide: "buy" | "sell" | undefined;
  pmSellProceeds?: number; pfSellProceeds?: number; positionEvents?: { sells: PositionSellEvent[] };
}
export interface DiagnosticOrderRecord {
  orderId: string; provider: string; accountId: number; linkId: number; status: string;
  shares: number | undefined; side: unknown;
}
export interface LookupPayloadInput {
  ok: unknown; user?: unknown; anchor?: unknown; link?: unknown; linkType?: unknown; groupLabel?: unknown;
  logWindow?: unknown; observation?: unknown; diagnosticSource?: unknown; legacyLogsLoaded?: unknown; ordersQueried?: unknown;
  orders?: readonly DiagnosticOrderInput[] | null;
  logs?: readonly DiagnosticLogInput[] | null;
  unrelatedLogs?: readonly DiagnosticLogInput[] | null;
  logStats?: unknown;
}
export interface AdminOrderLogPayload {
  ok: true; user: unknown; anchor: unknown; link: unknown; linkType: unknown; groupLabel: unknown;
  logWindow: unknown; observation: unknown; diagnosticSource: unknown; legacyLogsLoaded: unknown; ordersQueried: unknown;
  orders: readonly DiagnosticOrderInput[]; logs: readonly DiagnosticLogInput[]; unrelatedLogs: readonly DiagnosticLogInput[];
  logStats: unknown;
  platforms: PlatformSection<DiagnosticOrderInput, DiagnosticLogInput>[];
  orderSections: OrderSection<DiagnosticOrderInput, DiagnosticLogInput>[];
  legSections: DiagnosticLeg<DiagnosticOrderInput, DiagnosticLogInput>[];
}
export interface DirectObservationResult<Q extends ObservationQuery, A = unknown> {
  ok: true; user: { id: unknown; userName: unknown }; anchor: A; link: unknown;
  linkType: "未知" | "OB单边" | "手动" | "单边" | "套利" | "hash";
  groupLabel: string; observation: Q & ObservationSummary; diagnosticSource: string; legacyLogsLoaded: false; ordersQueried: unknown;
  logWindow: { fromMs: number; toMs: number }; orders: NormalizedOrderRow[]; logs: never[]; unrelatedLogs: never[]; logsRaw: never[];
  logStats: { total: number; related: number; unrelated: number; truncated: boolean; limit: number };
}
export interface LookupReportInput {
  ok: unknown; error?: unknown; user?: { id?: unknown; userName?: unknown } | null;
  anchor?: { type?: unknown; value?: unknown }; link?: unknown; linkType?: unknown; groupLabel?: unknown;
  logWindow?: { fromMs?: unknown; toMs?: unknown };
  orders?: readonly { createAt?: unknown; provider?: unknown; status?: unknown; item?: unknown; odds?: unknown; betMoney?: unknown; orderId?: unknown }[];
  logs?: readonly { createAt?: unknown; kind?: unknown; summary?: unknown }[];
}
export function normalizeOrderRow(row: unknown): NormalizedOrderRow | null;
/** The paused sports converter remains implemented in the existing JS entry. */
export function footballOrderToLogOrderRow(row: unknown): DiagnosticOrderRow | null;
export function toAdminOrderLogPayload<R extends LookupPayloadInput>(result: R): R | AdminOrderLogPayload;
export function diagnosticOrderRecords(orders: readonly DiagnosticOrderRow[]): DiagnosticOrderRecord[];
export function directObservationResult<Q extends ObservationQuery, A>(user: { id?: unknown; user_name?: unknown }, anchor: A, link: unknown, query: Q, orders: readonly DiagnosticOrderRow[], ordersQueried: unknown): DirectObservationResult<Q, A>;
export function formatLookupReport(result: LookupReportInput): string;
export function formatCnTime(ts: unknown): string;
