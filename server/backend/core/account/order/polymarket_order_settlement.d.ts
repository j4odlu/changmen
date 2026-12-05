export interface PolymarketSettlementRow {
  money?: unknown;
  bet_money?: unknown;
  status?: unknown;
}

/** Field values retain their wire/storage form until the existing policies read them. */
export interface PolymarketSettlementSaveInput {
  prevRow?: PolymarketSettlementRow | null;
  prevRaw: Record<string, unknown>;
  incoming: Record<string, unknown>;
  raw: Record<string, unknown>;
  money: number;
  betMoney: number;
}

export interface PolymarketSettlementSaveResult {
  raw: Record<string, unknown>;
  money: number;
  bet_money: number;
}

export declare function mergePolymarketSettlementForSave(input: PolymarketSettlementSaveInput): PolymarketSettlementSaveResult;
