import type { NonPmSaveResult } from "./save_non_pm.js";

export interface PredictFunPreviousSaveRow {
  money?: unknown;
  bet_money?: unknown;
}

export declare function mergePredictFunLogicalSave(prevRow: PredictFunPreviousSaveRow | null | undefined, prevRaw: Record<string, unknown>, merged: Record<string, unknown>, money: number, bet_money: number): NonPmSaveResult;
