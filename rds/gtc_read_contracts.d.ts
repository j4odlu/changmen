// Read-only declarations for existing persisted GTC execution queries; SQL stays in RDS.
declare module "@changmen/db" {
  export function listPmGtc(owner: unknown, betRowId?: unknown, knownRevisions?: Readonly<Record<string, unknown>>): Promise<import("@changmen/shared/pm_gtc").GtcExecution[]>;
  export function listPmGtcByIds(owner: unknown, ids: readonly unknown[]): Promise<import("@changmen/shared/pm_gtc").GtcExecution[]>;
}
