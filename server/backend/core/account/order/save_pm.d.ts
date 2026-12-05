import type { PolymarketSettlementSaveResult } from "./polymarket_order_settlement.js";

export interface PolymarketPreviousSaveRow {
  order_id?: unknown;
  provider?: unknown;
  Type?: unknown;
  status?: unknown;
  Status?: unknown;
  money?: unknown;
  bet_money?: unknown;
}

/** Raw field values are read by the existing merge rules; amounts are already parsed. */
export declare function mergePolymarketProviderSave(
  prevRow: PolymarketPreviousSaveRow | null | undefined,
  prevRaw: Record<string, unknown>, o: Record<string, unknown>, pmOrigin: unknown,
  merged: Record<string, unknown>, money: number, bet_money: number,
): PolymarketSettlementSaveResult;
