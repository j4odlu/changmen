// Types for existing read-only Builder report facade methods.
// SQL, visibility filtering, ordering and failure defaults remain in RDS.
declare module "@changmen/db" {
  export function fetchProfilesAdmin(): Promise<Record<string, unknown>[]>;
  export function fetchTeams(): Promise<Record<string, unknown>[]>;
  export function fetchPolymarketPlayersForTradeLookup(): Promise<Record<string, unknown>[]>;
  export function fetchPolymarketOrdersInRange(startMs: number, endMs: number, userIds?: readonly unknown[], limit?: number): Promise<Record<string, unknown>[]>;
  export function fetchPolymarketOrderStatsInRange(startMs: number, endMs: number, userIds?: readonly unknown[]): Promise<unknown>;
  export function fetchPolymarketOrderAnalytics(startMs: number, endMs: number, userIds?: readonly unknown[]): Promise<unknown>;
}
