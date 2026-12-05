import type * as entry from "./payload.js";
import * as native from "./lookup_payload_projection.ts";
const boundary: Omit<typeof entry, "footballOrderToLogOrderRow"> = native;
const reverse: typeof native = boundary;
const row = { order_id: "o1", provider: "OB", player_id: "12", link: -1, create_at: 10, raw: { pmShares: "2", pmSide: "buy" } };
const normalized: entry.NormalizedOrderRow | null = native.normalizeOrderRow(row);
const record: entry.DiagnosticOrderRecord = native.diagnosticOrderRecords(Object.freeze([row]))[0];
const query = { status: "available", events: Object.freeze([{ occurredAt: 1 }]), marker: "raw" };
const direct = native.directObservationResult({ id: "u1" }, {}, -1, query, Object.freeze([row]), true);
native.toAdminOrderLogPayload(direct);
native.formatLookupReport(direct);
const marker: string = direct.observation.marker;
const time: number = direct.logWindow.fromMs;
const legacy: false = direct.legacyLogsLoaded;
const side: unknown = record.side;
const failure = { ok: false, error: "missing", marker: 42 };
const failed: typeof failure | entry.AdminOrderLogPayload = native.toAdminOrderLogPayload(failure);
const body: string = native.formatLookupReport({ ok: false, error: "missing" });
const clock: string = native.formatCnTime(null);
// @ts-expect-error Normalization retains null for falsy rows.
const alwaysOrder: entry.NormalizedOrderRow = native.normalizeOrderRow(null);
// @ts-expect-error Diagnostic order records require an array.
native.diagnosticOrderRecords(row);
// @ts-expect-error Explicit observation projection needs an event collection.
native.directObservationResult({}, {}, 0, { status: "available" }, [], false);
// @ts-expect-error Raw diagnostic sides require narrowing.
const knownSide: "buy" | "sell" = record.side;
void [boundary, reverse, normalized, marker, time, legacy, side, failed, body, clock, alwaysOrder, knownSide];
