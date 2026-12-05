import { fetchOrdersByExecutionPage, fetchOrderExecutionIdentities } from "./rds/orderModes/read.js";
import { listPmGtcClientImport } from "./rds/orderModes/gtc/pm_gtc_client_import.js";
import { fetchOrderObservations, insertOrderObservations } from "./rds/order_observation_store.js";
import { fetchMoneyLogById, upsertMoneyLog, deleteMoneyLogsByPlayer } from "./rds/money_log_store.js";
const page: Promise<{ rows: Record<string, unknown>[]; total: unknown }> = fetchOrdersByExecutionPage("2026-12-04", 7, "GTC", [], "2", "20");
const observations = fetchOrderObservations(7, 0, 20, [], { eventId: "event" });
const money = fetchMoneyLogById("1", 7);
const identity: Promise<unknown[]> = fetchOrderExecutionIdentities(7, { strict: true });
const legacy: Promise<unknown[]> = listPmGtcClientImport(7);
const removed: Promise<boolean> = deleteMoneyLogsByPlayer("9", 7);
void [page, observations, money, identity, legacy, removed];
// @ts-expect-error execution page anchors are an array
fetchOrdersByExecutionPage("2026-12-04", 7, "GTC", {});
// @ts-expect-error observation inserts require an event collection
insertOrderObservations(7, {});
// @ts-expect-error money write input must expose row fields
upsertMoneyLog(123);
// @ts-expect-error stored legacy records remain unvalidated
const typedLegacy: Promise<{ id: string }[]> = listPmGtcClientImport(7);
void typedLegacy;
