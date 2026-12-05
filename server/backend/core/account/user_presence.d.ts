export interface PresenceProfileRow { preferences?: unknown; }
export interface PresenceState { lastActiveAt: number; isOnline: 0 | 1; }
export interface LegacyPresenceSession {
  userId?: unknown;
  lastActiveAt?: unknown;
  createdAt?: unknown;
}
export type LegacyPresenceMigrationResult = {
  migrated: 0; skipped: true; reason?: "no_db";
} | {
  migrated: number; skipped?: never; reason?: never;
};

export const ONLINE_WINDOW_MS: number;
export function migrateLegacySessionsJsonToRds(): Promise<LegacyPresenceMigrationResult>;
export function touchUserPresence(userId: unknown): void;
export function getUserLastActiveAt(userId: unknown): number;
export function getOnlineUserIdSet(now?: number): Set<string>;
export function isUserOnline(userId: unknown, now?: number): boolean;
export function resolvePresenceState(userId: unknown, profileRow?: PresenceProfileRow | null, now?: number): PresenceState;
