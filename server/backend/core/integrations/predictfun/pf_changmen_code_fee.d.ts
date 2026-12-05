export const CHANGMEN_CODE_FEE: 'Changmencodefee';
export interface PfCodeFeeParts { rateBps?: unknown; shares?: unknown; usdt?: unknown }
export interface PfCodeFeePatch { pfChangmenCodeFeeRateBps?: number; pfChangmenCodeFeeShares?: number; pfChangmenCodeFeeUsdt?: number }
export function readChangmenCodeFeeRateBps(raw?: unknown): number | undefined;
export function readChangmenCodeFeeShares(raw?: unknown): number | undefined;
export function readChangmenCodeFeeUsdt(raw?: unknown): number | undefined;
export function changmenCodeFeeSavePatch(parts?: PfCodeFeeParts): PfCodeFeePatch;
