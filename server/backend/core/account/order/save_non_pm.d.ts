/** Both common policies mutate and return the supplied raw record. */
export interface NonPmSaveResult {
  raw: Record<string, unknown>;
  money: number;
  bet_money: number;
}

export declare function finalizeNonPolymarketSave(merged: Record<string, unknown>, prevRaw: Record<string, unknown>, money: number, bet_money: number): NonPmSaveResult;
export declare function mergeOtherProviderLogicalSave(merged: Record<string, unknown>, prevRaw: Record<string, unknown>, money: number, bet_money: number): NonPmSaveResult;
