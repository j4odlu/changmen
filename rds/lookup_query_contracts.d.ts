// Read-only lookup ports already exported by the existing JS DB facade.
declare module "@changmen/db" {
  export interface LookupQueryUser { id?: unknown; user_name?: unknown }
  export interface LookupObservationEvent {
    occurredAt?: unknown; provider?: unknown; orderId?: unknown; accountId?: unknown; linkId?: unknown;
    [key: string]: unknown;
  }
  export interface LookupObservationQuery extends Record<string, unknown> {
    status: unknown; events: readonly LookupObservationEvent[]; truncated?: unknown;
  }
  export interface LookupQueryOrderRow extends Record<string, unknown> {
    order_id?: unknown; provider?: unknown; player_id?: unknown; link?: unknown; raw?: Record<string, unknown> | null;
  }
  export function fetchUserById(userId: unknown): Promise<LookupQueryUser | null>;
  export function fetchUserByName(userName: unknown): Promise<LookupQueryUser | null>;
  export function fetchOrderObservations(userId: unknown, link: unknown, limit?: unknown, orderRefs?: readonly unknown[], selector?: Readonly<Record<string, unknown>>): Promise<LookupObservationQuery>;
  export function fetchOrdersByLinks(userId: unknown, links: readonly unknown[]): Promise<LookupQueryOrderRow[]>;
}
