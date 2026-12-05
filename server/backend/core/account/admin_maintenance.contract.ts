import type * as entry from "./admin_maintenance.js";
import * as implementation from "./admin_maintenance_report.ts";

const boundary: typeof entry = implementation;
const reverse: typeof implementation = boundary;
const shared: () => Promise<entry.SharedVenueAccountsReport> = implementation.listSharedVenueAccounts;
const duplicate: () => Promise<entry.DuplicateOrderIdsReport> = implementation.listDuplicateOrderIds;
const combined: () => Promise<entry.AdminMaintenanceReport> = implementation.getAdminMaintenanceReport;
const buckets: entry.DiagnosticBuckets = { ordinary: 1, constructor: "legacy" };
// @ts-expect-error Diagnostic reads stay asynchronous.
const synchronous: entry.AdminMaintenanceReport = implementation.getAdminMaintenanceReport();
// @ts-expect-error A plain-object bucket is not guaranteed to hold a numeric counter.
const count: number = buckets.constructor;
// @ts-expect-error Duplicate groups expose only the existing two kinds.
const invalidKind: entry.DuplicateOrderGroup["kind"] = "other";
// @ts-expect-error Projected account deletion flags are boolean.
const invalidFlag: entry.SharedVenuePlayer["deleted"] = "false";
void [boundary, reverse, shared, duplicate, combined, buckets, synchronous, count, invalidKind, invalidFlag];
