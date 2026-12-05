import type * as entry from "./admin_orders.js";
import * as native from "./admin_order_service.ts";
import type { OrderLogLookupResult } from "../admin_tools/user_log_lookup.js";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const row: entry.AdminOrderDto = native.mapAdminOrderRow({ id: "7", user_id: "u", raw: { matchId: "8" } }, { byId: new Map([[8, undefined]]) });
const page: Promise<entry.AdminOrderPage> = native.listAdminOrders({ pageIndex: "2.5", playerId: "7" }, { role: "leader" });
const matrix: Promise<entry.AdminOrderMatrix> = native.listAdminOrdersMatrix({ date: "2026-11-20" });
const display: Promise<readonly ({ playerId: string; retained: boolean } & entry.AdminPlayerDisplay)[]> = native.attachPlayerDisplayToAdminOrders(Object.freeze([{ playerId: "7", retained: true }]));
const ids: unknown[] = native.parseAdminOrderIdList({ retained: true });
const deleted: Promise<{ deleted: unknown }> = native.deleteAdminOrders({ ids: ["7"] });
const logs: Promise<entry.AdminOrderLogPayload> = native.listAdminOrderLogs({ userId: "u", linkId: 0 });
const diagnostic: OrderLogLookupResult = { ok: false, error: "failure" };
// @ts-expect-error Raw map values are retained without conversion.
const time: number = row.matchStartTime;
// @ts-expect-error Deletion is asynchronous.
const immediate: { deleted: unknown } = native.deleteAdminOrders();
// @ts-expect-error The implementation does not guard null bodies.
native.listAdminOrders(null);
// @ts-expect-error Raw order projection input is required.
native.mapAdminOrderRow(null);
// @ts-expect-error Diagnostic ok flag is a boolean.
const invalid: OrderLogLookupResult = { ok: "false" };
void [boundary, reverse, row, page, matrix, display, ids, deleted, logs, diagnostic, time, immediate, invalid];
