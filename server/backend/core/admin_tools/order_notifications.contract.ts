import type * as entry from "./order_notify.js";
import type * as setupEntry from "./setup.js";
import * as native from "./order_notification_service.ts";
import * as setupNative from "./admin_hook_setup.ts";
import { fetchPlayerById, fetchProfileById, setOrdersInsertedHook } from "@changmen/db";
import { computeLogWindow, filterRelevantLogs } from "./user_log_lookup/rules.js";
import { buildLegSections, buildOrderSections, buildPlatformSections } from "./user_log_lookup/sections.js";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const setupBoundary: typeof setupEntry = setupNative;
const setupReverse: typeof setupNative = setupBoundary;
const row: entry.NotificationOrderRow = { user_id: "u1", player_id: 12, link: -1, provider: "OB", odds: "2.1" };
const label: "套利" | "单边" | "hash" = native.linkTypeLabel(row.link);
const link: string = native.formatLinkId(row.link);
const age: boolean = native.shouldNotifyOrderCreateAt(row.create_at);
const filter: boolean = native.shouldNotifyAdminOrder(row.link, row.create_at, row.provider, Date.now());
const text: string = native.formatAdminOrderTelegramBody({ order: row });
const pending: Promise<void> = native.notifyNewOrdersFromRows(Object.freeze([row]));
const queued: void = native.enqueueNewOrdersFromRows([row]);
native.enqueueNewOrdersFromRows(null);
native.notifyNewOrdersFromRows();
const profile: Record<string, unknown> | null = await fetchProfileById("u1");
const player: Record<string, unknown> | null = await fetchPlayerById(12);
setOrdersInsertedHook(native.enqueueNewOrdersFromRows);
const diagnosticOrder = { orderId: "o1", createAt: 1, provider: "OB", marker: 42 };
const diagnosticLog = { id: "l1", createAt: 1, provider: "OB", kind: "bet", marker: "raw" };
const window: { fromMs: number; toMs: number } | null = computeLogWindow([row]);
const relevantMarker: string | undefined = filterRelevantLogs([diagnosticOrder], [diagnosticLog]).relevant[0]?.marker;
const platformMarker: number | undefined = buildPlatformSections([diagnosticOrder], [diagnosticLog])[0]?.orders[0]?.marker;
const orderMarker: number | undefined = buildOrderSections([diagnosticOrder], [diagnosticLog])[0]?.order?.marker;
const legMarker: string | undefined = buildLegSections([diagnosticOrder], [diagnosticLog])[0]?.attempts[0]?.logs[0]?.marker;
// @ts-expect-error A formatted notification needs an order object.
native.formatAdminOrderTelegramBody({ userName: "u1" });
// @ts-expect-error A row batch is an array, not a single order.
native.notifyNewOrdersFromRows(row);
// @ts-expect-error Enqueueing does not expose a promise to the persistence hook.
const blocking: Promise<void> = native.enqueueNewOrdersFromRows([row]);
// @ts-expect-error The explicit reference clock is numeric.
native.shouldNotifyOrderCreateAt(row.create_at, "now");
// @ts-expect-error The read-only database payload must be narrowed before use.
const playerName: string = player?.playerName;
void [boundary, reverse, setupBoundary, setupReverse, label, link, age, filter, text, pending, queued, profile, window, relevantMarker, platformMarker, orderMarker, legMarker, blocking, playerName];
