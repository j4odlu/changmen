import type { PermissionProfile } from "../auth/admin_auth.js";
import type { OrderReadRow, OrderProjection } from "./order/dto.js";
export interface AdminOrderStartIndex { byId?: unknown; byTitle?: unknown }
export interface AdminOrderDto {
  id: number;
  userId: string;
  playerId: number;
  orderId: string;
  linkId: number;
  provider: string;
  match: string;
  bet: string;
  item: string;
  odds: number;
  betMoney: number;
  money: number;
  status: string;
  createAt: number;
  matchId: number;
  matchKey: string;
  matchLabel: string;
  matchStartTime: unknown;
  domain: OrderProjection["Domain"];
  sport: OrderProjection["Sport"];
  source: OrderProjection["Source"];
  game: OrderProjection["Game"];
  pmTokenId: OrderProjection["PmTokenId"];
  pmShares: OrderProjection["PmShares"];
  pmFillPrice: OrderProjection["PmFillPrice"];
  pmStakeUsdc: OrderProjection["PmStakeUsdc"];
  pmFeeUsdc: OrderProjection["PmFeeUsdc"];
  pmConditionId: OrderProjection["PmConditionId"];
  pmOrigin: OrderProjection["PmOrigin"];
  pmAttributedSellShares: OrderProjection["PmAttributedSellShares"];
  pmRealizedPnlUsdc: OrderProjection["PmRealizedPnlUsdc"];
  pmSellProceeds: OrderProjection["PmSellProceeds"];
  pmLastSellOrderId: OrderProjection["PmLastSellOrderId"];
  pmSellState: OrderProjection["PmSellState"];
  pmSide: OrderProjection["PmSide"];
  pmBuyOrderId: OrderProjection["PmBuyOrderId"];
  pfSide: OrderProjection["PfSide"];
  pfBuyOrderId: OrderProjection["PfBuyOrderId"];
  pfSellState: OrderProjection["PfSellState"];
  pfShares: OrderProjection["PfShares"];
  pfHoldShares: OrderProjection["PfHoldShares"];
  pfNotionalUsdt: OrderProjection["PfNotionalUsdt"];
  pfFillCostUsdt: OrderProjection["PfFillCostUsdt"];
  pfBookPrice: OrderProjection["PfBookPrice"];
  pfTokenId: OrderProjection["PfTokenId"];
  pfMarketId: OrderProjection["PfMarketId"];
  pfSellOrderId: OrderProjection["PfSellOrderId"];
  pfSellProceeds: OrderProjection["PfSellProceeds"];
  pfFeeAmountWei: OrderProjection["PfFeeAmountWei"];
  pfFeeType: OrderProjection["PfFeeType"];
  pfFeeUsdt: OrderProjection["PfFeeUsdt"];
  pfFeeRateBps: OrderProjection["PfFeeRateBps"];
  pfChangmenCodeFeeRateBps: OrderProjection["PfChangmenCodeFeeRateBps"];
  pfChangmenCodeFeeShares: OrderProjection["PfChangmenCodeFeeShares"];
  pfChangmenCodeFeeUsdt: OrderProjection["PfChangmenCodeFeeUsdt"];
  positionEvents: OrderProjection["PositionEvents"];
  pmSubmittedPrice?: OrderProjection["PmSubmittedPrice"];
  pmMatchResult?: string;
  pmSettlement?: OrderProjection["PmSettlement"];
  pmGtcExecutionId?: OrderProjection["PmGtcExecutionId"];
  pmGtcBuyShares?: OrderProjection["PmGtcBuyShares"];
}
export interface AdminPlayerDisplay { playerName?: string; platformName?: string; venueAccountName?: string; playerDeleted?: boolean }
export interface AdminOrderQuery extends Record<string, unknown> { date?: unknown; pageIndex?: unknown; pageSize?: unknown; userId?: unknown; provider?: unknown; playerId?: unknown; player_id?: unknown }
export interface AdminOrderPage { date: string; list: readonly (AdminOrderDto & AdminPlayerDisplay)[]; total: number; pageIndex: number; pageSize: number; hasMore: boolean }
export interface AdminOrderMatrix { date: string; list: readonly (AdminOrderDto & AdminPlayerDisplay)[]; total: number }
export interface AdminOrderLogPayload extends Record<string, unknown> { ok: boolean; error?: string }
export declare function mapAdminOrderRow(r: OrderReadRow, startIndex?: unknown): AdminOrderDto;
export declare function attachPlayerDisplayToAdminOrders<T extends { playerId?: unknown }>(list?: readonly T[] | null): Promise<readonly (T & AdminPlayerDisplay)[]>;
export declare function listAdminOrders(body?: AdminOrderQuery, caller?: PermissionProfile | null): Promise<AdminOrderPage>;
export declare function parseAdminOrderIdList(raw: unknown): unknown[];
export declare function deleteAdminOrders(body?: AdminOrderQuery, caller?: PermissionProfile | null): Promise<{ deleted: unknown }>;
export declare function listAdminOrdersMatrix(body?: AdminOrderQuery, caller?: PermissionProfile | null): Promise<AdminOrderMatrix>;
export declare function listAdminOrderLogs(body?: AdminOrderQuery, caller?: PermissionProfile | null): Promise<AdminOrderLogPayload>;
