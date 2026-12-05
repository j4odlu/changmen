export interface AdminBlackMoneyQuery {
  userId?: string;
  userIds?: string[];
  startAt?: number;
  endAt?: number;
  provider?: string;
  keyword?: string;
  pageIndex: number;
  pageSize: number;
}

export function fetchAdminBlackMoney(query: AdminBlackMoneyQuery): Promise<{
  list: Record<string, unknown>[];
  total: number;
  totals: { currency: string; money: number; count: number }[];
}>;
