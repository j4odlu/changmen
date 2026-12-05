export interface PrematchBet {
  Sources?: { Polymarket?: { HomeID?: unknown; AwayID?: unknown } | null } | null;
}
export interface PrematchMatch extends Record<string, unknown> { Bets?: readonly PrematchBet[] | null }
export type PrematchLoader = (tokens: string[]) => unknown | PromiseLike<unknown>;
/** Rows are copied; nested match values and selected saved snapshots retain their references. */
export declare function attachPmPrematchPrices<T extends PrematchMatch>(matches: readonly T[], load?: PrematchLoader): Promise<(Omit<T, "PmPrematch"> & { PmPrematch: Record<string, unknown> })[]>;
