import type * as boundary from "./user_presence.js";
import * as implementation from "./user_presence_state.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const touch: (userId: unknown) => void = implementation.touchUserPresence;
const state: boundary.PresenceState = implementation.resolvePresenceState("owner", { preferences: { lastActiveAt: "7" } }, 8);
const online: Set<string> = implementation.getOnlineUserIdSet(8);
const migrate: () => Promise<boundary.LegacyPresenceMigrationResult> = implementation.migrateLegacySessionsJsonToRds;
void [entry, reverse, touch, state, online, migrate];
// @ts-expect-error Online flags retain the existing numeric 0/1 response shape.
const boolFlag: boundary.PresenceState = { lastActiveAt: 7, isOnline: true };
// @ts-expect-error Online IDs are normalized string keys.
const numericIds: Set<number> = implementation.getOnlineUserIdSet();
// @ts-expect-error Caller-provided times are numeric at typed boundaries.
implementation.isUserOnline("owner", "now");
// @ts-expect-error Legacy migration remains asynchronous.
const synchronous: () => boundary.LegacyPresenceMigrationResult = implementation.migrateLegacySessionsJsonToRds;
void [boolFlag, numericIds, synchronous];
