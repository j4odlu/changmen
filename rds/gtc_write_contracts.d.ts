// Existing financial validation and Link predicates; runtime implementation and SQL stay in RDS.
declare module "@changmen/db" {
  export function resolveGtcFinancialOrder(
    row: Pick<import("@changmen/shared/pm_gtc_order").GtcOrderFactsState, "orderId" | "fee" | "complete" | "fills" | "matched" | "principal"> & { financialOrder?: unknown },
    incoming: unknown,
  ): import("@changmen/shared/pm_gtc_order").GtcFinancialOrder | undefined;
  export function isConfirmedClientBindLink(link: unknown): boolean;
  export function isCreateAtPlaceholderLink(link: unknown, createAt: unknown): boolean;
  export function isBackendBindPlaceholderLink(link: unknown, createAt: unknown): boolean;
  export function isInsertTimePlaceholderLink(link: unknown, createAt: unknown): boolean;
  export function isHashLink(link: unknown): boolean;
}
