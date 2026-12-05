export interface PfFeeOfficialInput { pfWalletFee?: unknown; fee?: unknown }
export interface PfOfficialFee { amountWei?: string; type?: "COLLATERAL" | "SHARES"; usdt?: number }
export interface PfHoldSharesInput { pfSide?: unknown; pfShares?: unknown; pfSharesWei?: unknown; pfFeeType?: unknown; pfFeeAmountWei?: unknown }
export interface PfCollateralFeeInput { pfFeeType?: unknown; type?: unknown; pfFeeUsdt?: unknown; usdt?: unknown; pfFeeAmountWei?: unknown; amountWei?: unknown }
export interface PfBuyFeeResult { holdShares: number; changmenCodeFeeShares: number; changmenCodeFeeRateBps: number }
export interface PfSellFeeResult { proceedsUsdt: number; changmenCodeFeeUsdt: number; changmenCodeFeeRateBps: number }
export interface PfFeeStoredRow extends PfHoldSharesInput { pfFeeUsdt?: unknown; PfFeeAmountWei?: unknown; PfFeeType?: unknown; PfFeeUsdt?: unknown; PfSharesWei?: unknown; PfShares?: unknown; PfSide?: unknown }
export interface PfFeeShareOptions { pfShares?: unknown; pfSharesWei?: unknown }
export interface PfFeeSavePatch { pfFeeAmountWei?: string; pfFeeType?: "COLLATERAL" | "SHARES"; pfFeeUsdt?: number; pfHoldSharesWei?: string; pfHoldShares?: number }
export declare function extractPfFeeFromOfficial(official?: PfFeeOfficialInput | null): PfOfficialFee;
export declare function decimalSharesToWei(amount?: unknown): bigint;
export declare function weiToSharesDecimal(wei?: unknown): number;
export declare function computePfHoldSharesWei(input?: PfHoldSharesInput | null): bigint | undefined;
export declare function computePfHoldShares(input?: PfHoldSharesInput | null): number | undefined;
export declare function netSellProceedsAfterCollateralFee(grossUsdt?: unknown, feePart?: PfCollateralFeeInput | null): number;
export declare function computeChangmenPfFeeAmount(amount?: unknown, feeRateBps?: unknown): number;
/** @deprecated Use computeChangmenPfFeeAmount. */
export declare function computeChangmenPfFeeUsdt(amountUsdt?: unknown, feeRateBps?: unknown): number;
export declare function applyChangmenBuyFeeToHoldShares(officialHoldShares?: unknown, feeRateBps?: unknown): PfBuyFeeResult;
export declare function netSellProceedsAfterChangmenFee(afterOfficialUsdt?: unknown, feeRateBps?: unknown): PfSellFeeResult;
export declare function resolvePfFeeSavePatch(official?: PfFeeOfficialInput | null, rdsRow?: PfFeeStoredRow | null, opts?: PfFeeShareOptions): PfFeeSavePatch;
