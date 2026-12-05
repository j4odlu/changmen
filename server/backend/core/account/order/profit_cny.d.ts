export interface ProfitAggregateOrder {
  id?: unknown;
  user_id?: unknown;
  order_id?: unknown;
  provider?: unknown;
  Type?: unknown;
  status?: unknown;
  Status?: unknown;
  raw?: unknown;
  money?: unknown;
  bet_money?: unknown;
  link?: unknown;
  create_at?: unknown;
}

export declare function moneyForProfitAggregate(order: unknown): number;
export declare function betMoneyForProfitAggregate(order: unknown): number;
export declare function dedupeOrdersByUserOrderId<T>(orders?: readonly T[] | null): T[];
