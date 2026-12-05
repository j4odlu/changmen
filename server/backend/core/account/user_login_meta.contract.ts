import type * as boundary from "./user_login_meta.js";
import * as implementation from "./user_login_metadata.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const record: (userId: unknown, clientIp: unknown) => Promise<boolean> = implementation.recordUserLastLogin;
const ip: string = implementation.normalizeClientIp("::1");
const fields: boundary.LastLoginFields = implementation.lastLoginFieldsFromProfile({ preferences: { lastLoginAt: "7" } });
const prefs: Record<string, unknown> = implementation.readPreferences({ preferences: { custom: true } });
const keys: Set<string> = implementation.PROFILE_META_PREFERENCE_KEYS;
void [entry, reverse, record, ip, fields, prefs, keys];
// @ts-expect-error Login persistence remains asynchronous.
const synchronous: (userId: unknown, clientIp: unknown) => boolean = implementation.recordUserLastLogin;
// @ts-expect-error Preference values remain unknown until a consumer handles their shape.
const unchecked: string = prefs.custom;
// @ts-expect-error Public login metadata has a numeric timestamp.
const rawFields: boundary.LastLoginFields = { lastLoginIp: "ip", lastLoginAt: "7" };
// @ts-expect-error System preference keys are strings.
implementation.PROFILE_META_PREFERENCE_KEYS.add(7);
void [synchronous, unchecked, rawFields];
