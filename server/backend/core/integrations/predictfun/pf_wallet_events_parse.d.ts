export type PfWalletSettlement = "filled" | "unfilled" | "pending";
export type PfWalletFeeType = "COLLATERAL" | "SHARES";
export type PfWalletEventType = "orderNotAccepted" | "orderExpired" | "orderCancelled" | "orderTransactionFailed" | "orderTransactionSuccess" | "orderAccepted" | "orderTransactionSubmitted";
export interface PfWalletFee { amountWei: string; type: PfWalletFeeType }
export interface PfWalletFeeHint { feeAmountWei?: unknown; feeType?: unknown; executedValueWei?: unknown }
export interface PfWalletHintInput extends PfWalletFeeHint { orderHash?: unknown; orderId?: unknown; type?: unknown; settlement?: unknown; executedSizeWei?: unknown }
export interface PfWalletSettlementHint { orderHash: string; orderId: string; type: PfWalletEventType; settlement: PfWalletSettlement; executedSizeWei?: string; executedValueWei?: string; executedPriceWei?: string; feeAmountWei?: string; feeType?: PfWalletFeeType }
export interface PfWalletAttachedFields { pfWalletFee?: PfWalletFee; pfExecutedValueWei?: string }
export interface PfWalletFilledStub extends PfWalletAttachedFields { status: "FILLED"; id?: unknown; amountFilled?: unknown; amount?: string; order: { hash: string; makerAmount?: unknown; takerAmount?: unknown }; pfWalletEvent?: unknown }
export interface PfWalletCancelledStub { status: "CANCELLED"; id?: unknown; order: { hash: string }; pfWalletEvent?: unknown }
export type PfWalletOfficialStub = PfWalletFilledStub | PfWalletCancelledStub;
export declare function parsePredictWalletFee(feeRaw?: unknown): PfWalletFee | null;
export declare function pfFeeAmountWeiToUsdt(amountWei?: unknown, type?: unknown): number | undefined;
export declare function parsePredictWalletEvent(raw?: unknown): PfWalletSettlementHint | null;
export declare function attachWalletFeeToOfficial<T extends object>(official: T, hint?: PfWalletFeeHint | null): T | (Omit<T, keyof PfWalletAttachedFields> & PfWalletAttachedFields);
export declare function attachWalletFeeToOfficial<T>(official: T, hint?: PfWalletFeeHint | null): T | PfWalletAttachedFields | null;
export declare function officialStubFromWalletHint(hint?: PfWalletHintInput | null): PfWalletOfficialStub | null;
