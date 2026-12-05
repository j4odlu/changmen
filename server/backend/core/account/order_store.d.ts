import type { ClientOrderProjection, OrderProjection } from "./order/dto.js";
import type { PolymarketSettlementSaveResult } from "./order/polymarket_order_settlement.js";
export { toDateKey } from "./order/date_key.js";
export { resolveStoredLink, resolvePfHoldSharesFromRaw, rowToOrder, scrubClientOrder, toClientOrder } from "./order/dto.js";
export { isPredictionSellForCount } from "./order/kinds.js";
export { alignRawPredictionSellLinksToBuys, enrichOrdersBelongingToDate, findOrderRowById, mergePredictionBuySellSiblings } from "./order/link.js";
export { applyPositionEventsOnSave, collectIncomingPositionSellEvents, normalizePositionSellEvent, readPositionSellEvents, upsertPositionSellEvents } from "./order/position_events.js";

export interface OrderStoreRow extends Record<string, unknown> {
  order_id?: unknown;
  user_id?: unknown;
  provider?: unknown;
  status?: unknown;
  Status?: unknown;
  raw?: unknown;
  link?: unknown;
  create_at?: unknown;
  money?: unknown;
  bet_money?: unknown;
}
export interface ClientOrderWithPlayer extends ClientOrderProjection { PlayerDeleted?: boolean }
export interface OrderSaveOptions { rayMonitorOnly?: unknown }
export interface ProfitRankOptions { includeExcluded?: unknown }
export interface UserProfitRankRow {
  UserID: number;
  UserName: string;
  Money: number;
  Count: number;
  BetMoney: number;
  Date: unknown;
}
export interface ParsedOrderBindRow { orderId: string; playerId: number; linkId: number; provider: string }
export interface OrderRebindResult { ok: boolean; msg?: unknown; orderId?: string; fromLinkId?: number; toLinkId?: number }

export declare function mergeOrderLogicalSave(prevRow: OrderStoreRow | null | undefined, prevRaw: Record<string, unknown>, o: Record<string, unknown>, pmOrigin?: unknown): PolymarketSettlementSaveResult;
export declare function attachPlayerDisplayToClientOrders(list?: readonly ClientOrderProjection[] | null): Promise<readonly ClientOrderWithPlayer[]>;
export declare function listByDate(date: unknown, userId: unknown): Promise<readonly ClientOrderWithPlayer[]>;
export declare function listByDatePage(date: unknown, userId: unknown, pageIndex?: unknown, pageSize?: unknown): Promise<{ list: readonly ClientOrderWithPlayer[]; total: number }>;
export declare function listByPlayer(playerId: unknown, userId: unknown, opts?: unknown): Promise<OrderProjection[]>;
export declare function saveOrder(playerId: unknown, orders: unknown, userId: unknown, typeFallback?: unknown, options?: OrderSaveOptions): Promise<boolean>;
export declare function listUserProfitRank(dateKey?: unknown, options?: ProfitRankOptions): Promise<UserProfitRankRow[]>;
export declare function parseOrderBindRow(row: unknown): ParsedOrderBindRow;
export declare function saveOrderBind(orders: unknown, userId: unknown): Promise<boolean>;
export declare function rebindOrderLink(userId: unknown, orderId: unknown, toLinkId: unknown): Promise<OrderRebindResult>;
export declare function ensureSeed(): void;
