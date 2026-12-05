import type { PermissionProfile } from "../auth/admin_auth.js";

export function getUserMoneyLogEvidence(logId: unknown, userId: string): Promise<string | null>;
export function getAdminMoneyLogEvidence(logId: unknown, caller: PermissionProfile): Promise<string | null>;
