/** Query capability of the unchanged JS common pool, isolated from legacy store inference. */
export interface RdsQueryPort {
  query<T extends Record<string, unknown> = Record<string, unknown>>(sql: string | { text: string; query_timeout?: number }, values?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }>;
}
export interface RdsPool extends RdsQueryPort {
  connect(): Promise<RdsQueryPort & { release(error?: unknown): void }>;
}
