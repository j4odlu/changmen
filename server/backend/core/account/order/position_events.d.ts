export interface PositionSellEvent {
  id: string;
  at: number;
  shares: number;
  proceeds: number;
  price?: number;
  pnl?: number;
  origin?: "external" | "changmen";
  status?: string;
}

/** Raw bags retain their stored shape until the existing event rules read them. */
export interface PositionEventFields {
  positionEvents?: unknown;
  sells?: unknown;
}

export interface PositionEventsSaveOptions {
  isSellRow?: boolean;
}

export interface PositionSellRowEvent {
  buyId: string;
  event: PositionSellEvent;
}

export declare function normalizePositionSellEvent(ev: unknown): PositionSellEvent | null;
export declare function readPositionSellEvents(raw: unknown): PositionSellEvent[];
export declare function collectIncomingPositionSellEvents(o: unknown, merged: unknown): PositionSellEvent[];
export declare function upsertPositionSellEvents(prev?: Iterable<unknown> | null, incoming?: Iterable<unknown> | null): PositionSellEvent[];
/** Mutates and returns the supplied row; previous and incoming bags are read only. */
export declare function applyPositionEventsOnSave<T>(merged: T, prevRaw: unknown, o: unknown, opts?: PositionEventsSaveOptions): T;
export declare function sellDbRowToPositionEvent(row: unknown): PositionSellRowEvent | null;
