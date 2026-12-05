import type * as adminBoundary from "./admin_auth.js";
import * as adminImplementation from "./admin_permissions.ts";
import type * as actionBoundary from "./action_permissions.js";
import * as actionImplementation from "./api_action_permissions.ts";

const adminEntry: typeof adminBoundary = adminImplementation;
const adminTypes: typeof adminImplementation = adminEntry;
const actionEntry: typeof actionBoundary = actionImplementation;
const actionTypes: typeof actionImplementation = actionEntry;
const profile: adminBoundary.PermissionProfile = { id: "owner", role: "leader", is_admin: 0, teamId: "team" };
const allowed: boolean = adminImplementation.canAccessAdminPanel(profile);
const result: actionBoundary.ActionAuthFailure | null = actionImplementation.checkActionAuth("Client_AdminUsers", profile);
const assertions: (profile: adminBoundary.PermissionProfile | null | undefined) => void = adminImplementation.assertAdmin;
const liveActions: Set<string> = actionImplementation.PUBLIC_ACTIONS;
void [adminEntry, adminTypes, actionEntry, actionTypes, allowed, result, assertions, liveActions];
// @ts-expect-error Permission checks return booleans.
const text: string = adminImplementation.isAdminUser(profile);
// @ts-expect-error Team IDs retain their raw value and must be narrowed before text use.
const team: string = adminImplementation.getTeamId(profile);
// @ts-expect-error Action names at typed call sites are text.
actionImplementation.checkActionAuth(7, profile);
// @ts-expect-error The exported live action sets contain text.
actionImplementation.ADMIN_ONLY_ACTIONS.add(7);
// @ts-expect-error A denial has success 0, never success 1.
const success: { success: 1 } | null = actionImplementation.checkActionAuth("Client_AdminUsers", profile);
void [text, team, success];
