/** Raw order fields retain their original values until the existing coercions run. */
export interface PredictionOrderFields {
  pmSide?: unknown;
  pmBuyOrderId?: unknown;
  pfSide?: unknown;
  pfBuyOrderId?: unknown;
}

export interface OrderKindRow {
  provider?: unknown;
  raw?: unknown;
}

export interface PredictionSellMeta {
  isSell: boolean;
  buyOrderId: string;
}

export declare function orderRaw(row: unknown): Record<string, unknown>;
export declare function predictionSellBuyIdFromRaw(row: unknown): string;
export declare function isPredictionBuyRawRow(row: unknown): boolean;
export declare function isPredictionSellRawRow(row: unknown): boolean;
export declare function isPredictionSellForCount(row: unknown): boolean;
export declare function predictionSellMetaFromSave(o: unknown, prevRaw: unknown, provider: unknown): PredictionSellMeta;
