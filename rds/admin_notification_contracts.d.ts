// Notification-facing types for existing JS DB facade exports. No write API is introduced.
declare module "@changmen/db" {
  export function isPbHashOrder(link: unknown, provider?: unknown): boolean;
  export function fetchProfileById(id: unknown): Promise<Record<string, unknown> | null>;
  export function fetchPlayerById(id: unknown): Promise<Record<string, unknown> | null>;
  export function setOrdersInsertedHook(fn: ((rows: Record<string, unknown>[]) => unknown) | null): void;
  export function setOrdersBoundHook(fn: ((rows: Record<string, unknown>[]) => unknown) | null): void;
}
