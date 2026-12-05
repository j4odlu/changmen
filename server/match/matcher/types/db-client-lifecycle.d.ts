/** Narrow existing DB lifecycle boundary; SQL and runtime implementation remain in @changmen/db. */
declare module "@changmen/db" {
  export interface ClientMatchLifecycleRow {
    readonly title?: string | null;
    readonly ended_at?: unknown;
    readonly [key: string]: unknown;
  }
  export interface ForceEndClientMatchWriteResult {
    id: number;
    ended: true;
    alreadyEnded: boolean;
    ended_at: unknown;
  }
  export function fetchClientMatchRow(id: number, columns?: string): Promise<ClientMatchLifecycleRow | null>;
  export function forceEndClientMatch(id: number, endedAt?: number): Promise<ForceEndClientMatchWriteResult>;
  export function clearClientMatchEndedAt(id: number): Promise<{ id: number; ended_at: null }>;
}
