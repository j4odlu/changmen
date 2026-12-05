export interface LoginMetadataProfileRow { preferences?: unknown; }
export interface LastLoginFields { lastLoginIp: string; lastLoginAt: number; }

export function readPreferences(row: LoginMetadataProfileRow | null | undefined): Record<string, unknown>;
export const PROFILE_META_PREFERENCE_KEYS: Set<string>;
export function normalizeClientIp(raw: unknown): string;
export function lastLoginFieldsFromProfile(row: LoginMetadataProfileRow | null | undefined): LastLoginFields;
export function recordUserLastLogin(userId: unknown, clientIp: unknown): Promise<boolean>;
