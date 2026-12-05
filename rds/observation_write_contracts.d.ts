// Existing observation-only insert port; no order or account mutation API.
declare module "@changmen/db" {
  export function insertOrderObservations(userId: unknown, events: readonly object[]): Promise<unknown>;
}
