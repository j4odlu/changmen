import type {OrderProjection} from '../../account/order/dto.js';
export interface PfPlayerOrderRow extends OrderProjection {
 pfOrderHash: string | undefined;
 pfApiOrderId: string | undefined;
 pfMarketId: string | undefined;
 pfTokenId: string | undefined;
 pfSharesWei: string | undefined;
 pfSellState: string | undefined;
 pfSide: string | undefined;
 pfBuyOrderId: string | undefined;
 pfFeeAmountWei: string | undefined;
 pfSellOrderId: string | undefined;
 pfLedgerState: string | undefined;
 pfShares: number | undefined;
 pfHoldShares: number | undefined;
 pfNotionalUsdt: number | undefined;
 pfFillCostUsdt: number | undefined;
 pfBookPrice: number | undefined;
 pfFeeUsdt: number | undefined;
 pfFeeRateBps: number | undefined;
 pfSellProceeds: number | undefined;
 pfChangmenCodeFeeRateBps: number | undefined;
 pfChangmenCodeFeeShares: number | undefined;
 pfChangmenCodeFeeUsdt: number | undefined;
 pfPendingCreditUsdt: number | undefined;
 pfRefundedAt: unknown;
 pfFeeType: 'SHARES' | 'COLLATERAL' | undefined;
 pfUserSigned: true | undefined;
}
/** Existing JS readers and balance/credit services; only stored-row projection is migrated. */
export declare function syncAccountRowInKv(accountId?: unknown, updates?: unknown, userId?: unknown): Promise<unknown>;
export declare function resolvePfBalance(player?: unknown, userId?: unknown, playerId?: unknown): Promise<number>;
export declare function loadPfOrders(playerId?: unknown, userId?: unknown): Promise<PfPlayerOrderRow[]>;
export declare function loadPfOrdersStrict(playerId?: unknown, userId?: unknown): Promise<PfPlayerOrderRow[]>;
export declare function publishPfBalance(playerId?: unknown, userId?: unknown, balance?: unknown): Promise<unknown>;
export declare function publishPfBalanceKnown(playerId?: unknown, userId?: unknown, balance?: unknown): Promise<unknown>;
export declare function applyPendingPfLedgerCredit(playerId?: unknown, userId?: unknown, row?: unknown): Promise<unknown>;
export declare function retryPendingPfLedgerCredits(playerId?: unknown, userId?: unknown): Promise<{creditedCount: number; creditedUsdt: number}>;
