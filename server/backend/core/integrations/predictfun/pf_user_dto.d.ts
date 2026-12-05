import type { UserPfSellState } from './pf_lifecycle.js';
export type PfUserVenueOrderKey = 'provider' | 'orderId' | 'odds' | 'createAt' | 'betMoney' | 'reward' | 'money' | 'status' | 'game' | 'match' | 'bet' | 'item' | 'link' | 'pfSide' | 'pfBuyOrderId' | 'pfSellState' | 'pfSellOrderId' | 'pfSellProceeds' | 'pfShares' | 'pfHoldShares' | 'pfNotionalUsdt' | 'pfBookPrice' | 'pfTokenId' | 'pfMarketId';
export type PfUserVenueOrder = Omit<Partial<Record<PfUserVenueOrderKey, unknown>>, 'pfSellState'> & { pfSellState?: UserPfSellState };
export interface PfUserBalanceInfo { accountId: number; balance: number; currency: string; totalProfit?: number; unsettle?: number; orderCount?: number; settledPnl?: number; openStake?: number }
export interface PfUserSubmitOrderInfo { orderId: unknown; code: unknown; bookPrice: unknown; bookOdds: unknown; playerId: unknown; pending: unknown; balance?: unknown; totalProfit?: unknown }
export interface PfUserGetOrderInfo { orderId: unknown; found: boolean; settlement: unknown; order: PfUserVenueOrder | null; refunded: boolean }
export interface PfUserSubmitSellInfo { buyOrderId: unknown; sellOrderId: unknown; shares: unknown; proceedsUsdt: unknown; profit: unknown; playerId: unknown; bookPrice?: unknown; bookOdds?: unknown; balance?: unknown; totalProfit?: unknown }
export function toUserPfVenueOrder(order?: unknown): PfUserVenueOrder | null;
export function toUserPfVenueOrders(orders?: unknown): PfUserVenueOrder[];
export function toUserPfBalanceInfo(info: Record<string, unknown>): PfUserBalanceInfo;
export function toUserPfBalanceInfo<T>(info: T): T | PfUserBalanceInfo;
export function toUserPfSubmitOrderInfo(info: Record<string, unknown>): PfUserSubmitOrderInfo;
export function toUserPfSubmitOrderInfo<T>(info: T): T | PfUserSubmitOrderInfo;
export function toUserPfGetOrderInfo(info: Record<string, unknown>): PfUserGetOrderInfo;
export function toUserPfGetOrderInfo<T>(info: T): T | PfUserGetOrderInfo;
export function toUserPfSubmitSellInfo(info: Record<string, unknown>): PfUserSubmitSellInfo;
export function toUserPfSubmitSellInfo<T>(info: T): T | PfUserSubmitSellInfo;
