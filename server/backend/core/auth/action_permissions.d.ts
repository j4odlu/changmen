import type { PermissionProfile } from "./admin_auth.js";

export interface ActionAuthFailure {
  success: 0;
  code?: "AUTH_REQUIRED";
  msg: string;
  info: null;
}

export const TEAM_READ_ACTIONS: ReadonlySet<string>;
export const PUBLIC_ACTIONS: Set<string>;
export const ADMIN_ONLY_ACTIONS: Set<string>;
export const LEADER_ALLOWED_ACTIONS: Set<string>;
export function checkActionAuth(action: string, user: PermissionProfile | null | undefined): ActionAuthFailure | null;
