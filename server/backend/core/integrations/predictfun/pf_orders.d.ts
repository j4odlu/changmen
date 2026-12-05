export type PfVenueOrderStatus = 'none' | 'pending' | 'reject' | 'win' | 'lose' | 'return';
export type PfOfficialVenueStatus = 'none' | 'pending' | 'reject';
export type PfOrderSettlement = 'filled' | 'unfilled' | 'timeout';
export type PfOrderProjectionInput = Partial<Record<"orderId" | "OrderID" | "status" | "Status" | "odds" | "Odds" | "betMoney" | "BetMoney" | "createAt" | "CreateAt" | "pfTokenId" | "pfMarketId" | "match" | "Match" | "item" | "Item" | "bet" | "Bet" | "money" | "Money" | "link" | "Link" | "pfSellState" | "pfSide" | "pfBuyOrderId" | "pfShares" | "pfHoldShares" | "pfNotionalUsdt" | "pfFillCostUsdt" | "pfBookPrice" | "pfFeeAmountWei" | "pfFeeType" | "pfFeeUsdt" | "pfFeeRateBps", unknown>>;
export interface PfProjectedVenueOrder {
 provider: 'PredictFun'; orderId: string; odds: number; createAt: number; betMoney: number; reward: 0; money: number; status: PfVenueOrderStatus; game: ''; match: string; bet: string; item: string;
 link: number | undefined;
 pfOfficialStatus: string | undefined;
 pfApiOrderId: string | undefined;
 pfOrderHash: string | undefined;
 pfAmountFilled: string | undefined;
 pfMarketId: string | undefined;
 pfTokenId: string | undefined;
 pfSellState: string | undefined;
 pfSide: string | undefined;
 pfBuyOrderId: string | undefined;
 pfFeeAmountWei: string | undefined;
 pfShares: number | undefined;
 pfHoldShares: number | undefined;
 pfNotionalUsdt: number | undefined;
 pfFillCostUsdt: number | undefined;
 pfBookPrice: number | undefined;
 pfFeeUsdt: number | undefined;
 pfFeeRateBps: number | undefined;
 pfFeeType: 'SHARES' | 'COLLATERAL' | undefined;
}
export declare function hasWalletFeeSignal(official?: unknown): boolean;
export declare function mapPredictOfficialStatusToVenue(status?: unknown): PfOfficialVenueStatus;
export declare function settlementFromPredictOfficialStatus(status?: unknown): PfOrderSettlement;
export declare function isPredictOfficialTerminal(status?: unknown): boolean;
export declare function extractPredictOrderHash(row?: unknown): string;
export declare function extractPredictOrderId(row?: unknown): string;
export declare function mapPredictOrderToVenueOrder(official?: unknown, rds?: PfOrderProjectionInput): PfProjectedVenueOrder;
export declare function isOpenChangmenOrderStatus(raw?: unknown): boolean;
/** Existing JS query and wallet orchestration; successful upstream payloads remain unvalidated. */
export interface PfOrderPollingOptions { attempts?: unknown; intervalMs?: unknown; feeRateBps?: unknown; timeoutMs?: unknown; fetchOrder?: (hash: string) => unknown | Promise<unknown> }
export declare function fetchPredictOrderByHash(hash?: unknown, jwt?: unknown): Promise<unknown>;
export declare function waitForPredictOrderTerminal(hash?: unknown, jwt?: unknown, opts?: PfOrderPollingOptions): Promise<unknown>;
export declare function fetchPredictOrdersList(query?: {status?: unknown; first?: unknown; after?: unknown}, jwt?: unknown): Promise<unknown[]>;
export declare function fetchHousePredictOrderByHash(hash?: unknown): Promise<unknown>;
export declare function fetchHousePredictOrderResolved(hashOrId?: unknown, opts?: PfOrderPollingOptions): Promise<unknown>;
export declare function awaitHouseOrderFee(official?: unknown, hash?: unknown, opts?: PfOrderPollingOptions): Promise<unknown>;
export declare function waitForHouseOrderTerminal(hash?: unknown, opts?: PfOrderPollingOptions): Promise<unknown>;
