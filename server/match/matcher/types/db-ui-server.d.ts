/** Existing standalone startup port; database initialization is awaited unchanged. */
declare module "@changmen/db" {
  export function initDatabaseUrl(): Promise<unknown>;
}
