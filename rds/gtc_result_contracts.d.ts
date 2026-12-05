// Existing result persistence and legacy-history read ports; implementation and SQL stay in RDS.
declare module "@changmen/db" {
  export function listPmGtcClientImport(owner: unknown): Promise<import("@changmen/shared/pm_gtc").GtcExecution[]>;
  export function savePmGtcConfirmedResult(owner: unknown, result: Readonly<Record<string, unknown>>): Promise<boolean>;
}
