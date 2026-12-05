import type {PfOrderSettlement} from './pf_orders.js';
export interface PfOfficialSyncResult {venueOrder: unknown; refunded: boolean; settlement: PfOrderSettlement}
/** Existing JS status synchronization; refund, fill and fee logic is unchanged. */
export declare function syncOfficialOrderToRds(playerId?: unknown, userId?: unknown, rdsRow?: unknown, official?: unknown): Promise<PfOfficialSyncResult>;
/** Successful official payloads remain opaque, matching the existing query boundary. */
export declare function lookupOfficialOrder(rdsRow?: unknown, orderId?: unknown, opts?: unknown): Promise<unknown>;
