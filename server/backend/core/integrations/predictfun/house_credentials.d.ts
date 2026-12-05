export interface PredictFunHouseCredentials { privateKey: string; predictAccount: string | undefined }
export function resolvePredictFunApiBase(): string;
export function resolvePredictFunApiKey(): string;
/** Legacy maintenance path; user signing does not require these credentials. */
export function resolvePredictFunHouseCredentials(): PredictFunHouseCredentials | null;
export function resolvePfHouseMaxStakeUsdt(): number;
export function isPredictFunHouseConfigured(): boolean;
export { resolvePfChangmenFeeRateBps, resolvePfChangmenBuyFeeRateBps, resolvePfChangmenSellFeeRateBps } from "./pf_changmen_fee_config.js";
