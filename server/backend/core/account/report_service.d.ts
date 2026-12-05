export interface MonthReportRow {
  Date: string;
  Profit: number;
  OrderCount: number;
  BetMoney: number;
  Rate: number;
  Hacked: number;
  RealProfit: number;
  Deposit: number;
  Withdraw: number;
  Wallet: number;
}

export interface MonthReport {
  month: string;
  userId: string | undefined;
  list: MonthReportRow[];
  total: MonthReportRow;
}

export declare function getMonthReport(month?: unknown, userId?: unknown, userIds?: readonly unknown[] | null): Promise<MonthReport>;
