export interface EmptyPage { list: unknown[]; total: number; pageIndex: number; pageSize: number }
export interface EmptyReportTotals {
  Profit: number; OrderCount: number; BetMoney: number; Rate: number; Hacked: number;
  RealProfit: number; Deposit: number; Withdraw: number; Wallet: number;
}
export interface EmptyReportRow extends EmptyReportTotals { Date: string }
export interface EmptyMonthReport { month: unknown; list: EmptyReportRow[]; total: EmptyReportTotals }
export declare function emptyPage(): EmptyPage;
/** Month parsing and its existing errors are retained; no new validation or coercion. */
export declare function monthReport(month?: unknown): EmptyMonthReport;
