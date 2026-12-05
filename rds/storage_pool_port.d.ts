/** Scoped to the root RDS TS modules' explicit ./rds/common.js import.
 * Legacy JS stores keep their existing inference through ./common.js.
 * Runtime remains the same common.js module; this describes only its query port.
 */
declare module "*rds/common.js" {
  export function getPgPool(): import("./storage_query_port.d.ts").RdsPool | null;
  export function _jsonb(value: unknown, fallback?: unknown): string | undefined;
}

declare module "*pg_pool.js" {
  export function getPgPool(...args: unknown[]): import("./storage_query_port.d.ts").RdsPool | null;
  export function ensurePgPoolReady(): Promise<unknown>;
}

declare module "*rds/profile_store.js" {
  export function insertProfile(id: unknown, profile: Record<string, unknown>): Promise<boolean>;
}

declare module "*resolve_database_url.js" {
  export function hasDatabaseUrlConfig(): boolean;
}
