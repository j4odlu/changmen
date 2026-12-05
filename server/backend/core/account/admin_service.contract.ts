import type * as entry from "./admin_service.js";
import * as native from "./admin_account_service.ts";
const boundary: typeof entry = native;
// The legacy public sanitize re-export exposes an unknown projection; its native DTO is more precise.
const reverse: Omit<typeof native, "sanitizeAccountForAdmin"> = boundary;
const setting: Record<string, unknown> = native.profileSettingForAdmin(null);
const redacted: unknown = native.redactAdminConfigValue({ token: "synthetic" });
const users: Promise<unknown[]> = native.listAdminUsers("day", { role: "leader", teamId: "t" });
const accounts: Promise<unknown[]> = native.listAdminAccounts({ role: "admin" });
const changed: Promise<unknown> = native.updateAdminAccountFields("u", "7", '{"pause":"false"}', { role: "admin" });
const role: Promise<unknown> = native.setAdminUserRole("u", "leader", "t");
const analytics: Promise<unknown> = native.getPlatformAnalytics({ all: "yes" }, null);
const noop: Promise<void> = native.assertProfileActive();
// @ts-expect-error Raw setting fields are not all normalized.
const raw: boolean = setting.betting;
// @ts-expect-error User mutation is asynchronous.
const immediate: boolean = native.createAdminUser("name", "123456");
// @ts-expect-error Existing unified permission profiles are objects.
native.listAdminAccounts("admin");
// @ts-expect-error Analytics does not add a null body guard.
native.getPlatformAnalytics(null);
void [boundary, reverse, setting, redacted, users, accounts, changed, role, analytics, noop, raw, immediate];
