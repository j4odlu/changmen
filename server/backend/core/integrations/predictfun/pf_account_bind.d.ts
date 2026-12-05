export interface PfBindingPlayerInput { venueMemberId?: unknown; accountData?: unknown }
export type PfAccountBindingResult = { ok: true } | { ok: false; msg: string };
export declare function resolvePfPredictAccountAddress(player?: PfBindingPlayerInput | null): string;
/** Existing JS database reader; ownership remains the caller's responsibility. */
export declare function loadPfPlayerPredictAccount(playerId?: unknown): Promise<string>;
export declare function assertSignedOrderMatchesPredictAccount(createOrderBody?: unknown, predictAccount?: unknown): PfAccountBindingResult;
