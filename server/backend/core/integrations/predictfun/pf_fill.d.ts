export interface PfOfficialFillInput {
  amount?: unknown;
  amountFilled?: unknown;
  pfExecutedValueWei?: unknown;
  executedValueWei?: unknown;
  fill?: unknown;
  order?: { side?: unknown; makerAmount?: unknown; takerAmount?: unknown } | null;
}
export interface PfBuyFillShares { sharesWei: bigint; shares: number; amountFilledRaw?: string }
export interface PfBuyFillCostOptions { excludeMakerAmount?: unknown }
export interface PfNotionalInput { shares?: unknown; bookPrice?: unknown; fallbackUsdt?: unknown }
export interface PfSellFillOptions { fallbackProceedsUsdt?: unknown; fallbackSharesWei?: unknown }
export interface PfSellFill extends PfBuyFillShares { proceedsUsdt: number; side: "buy" | "sell" }
export declare function parsePredictQuantityToWei(raw?: unknown): bigint;
export declare function extractBuyFillShares(official?: PfOfficialFillInput | null, fallbackWei?: unknown): PfBuyFillShares;
export declare function hasBuyFillCostSignal(official?: PfOfficialFillInput | null): boolean;
export declare function extractBuyFillCostUsdt(official?: PfOfficialFillInput | null, fallbackUsdt?: unknown, opts?: PfBuyFillCostOptions): number;
export declare function extractBuyNotionalUsdt(official?: PfOfficialFillInput | null, opts?: PfNotionalInput): number | undefined;
export declare function computePfNotionalUsdt(input?: PfNotionalInput | null): number | undefined;
export declare function extractSellFill(official?: PfOfficialFillInput | null, opts?: PfSellFillOptions): PfSellFill;
