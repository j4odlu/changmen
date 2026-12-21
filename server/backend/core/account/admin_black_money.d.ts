export function listAdminBlackMoney(body: Record<string, unknown>, caller: {
  id: string;
  role?: string;
  isAdmin?: boolean | number;
  teamId?: string | null;
}): Promise<{
  list: {
    id: number;
    userId: string;
    userName: string;
    playerId: number;
    playerName: string;
    platformName: string;
    provider: string;
    accountBalance: number | null;
    balanceUpdatedAt: number | null;
    accountCurrency: string;
    money: number;
    currency: string;
    description: string;
    createAt: number;
    updatedAt: number;
  }[];
  total: number;
  totals: { currency: string; money: number; count: number }[];
  pageIndex: number;
  pageSize: number;
}>;
