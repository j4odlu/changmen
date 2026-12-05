// Types for the three existing read-only DB facade methods used by PF.
// Runtime filtering, ownership scoping and strict/lenient errors remain in RDS.
declare module "@changmen/db" {
  export interface PfReadPlayerRow extends Record<string, unknown> {
    venueMemberId?: unknown;
    accountData?: unknown;
  }
  export function fetchPlayersByIds(playerIds: readonly unknown[]): Promise<PfReadPlayerRow[]>;
  export function fetchOrdersByPlayer(playerId: unknown, userId: unknown, opts?: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>[]>;
  export function fetchOrdersByPlayerStrict(playerId: unknown, userId: unknown, opts?: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>[]>;
}
