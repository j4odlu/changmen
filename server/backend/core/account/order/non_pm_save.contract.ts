import type * as commonEntry from "./save_non_pm.js";
import * as common from "./non_pm_save_policy.ts";
import type * as pfEntry from "./save_pf.js";
import * as pf from "./predictfun_save_policy.ts";

const commonBoundary: typeof commonEntry = common;
const commonReverse: typeof common = commonBoundary;
const pfBoundary: typeof pfEntry = pf;
const pfReverse: typeof pf = pfBoundary;
const previous: pfEntry.PredictFunPreviousSaveRow = { money: "7", bet_money: "8" };
const prevRaw = Object.freeze({ pfSide: "buy", pfFeeAmountWei: "100", pfShares: "5", extra: "retained" });
const merged: Record<string, unknown> = { status: "none", pfShares: "5" };
const result: commonEntry.NonPmSaveResult = pf.mergePredictFunLogicalSave(previous, prevRaw, merged, 0, 0);
const money: number = result.money;
const cost: number = result.bet_money;
common.finalizeNonPolymarketSave(merged, prevRaw, 0, 0);
common.mergeOtherProviderLogicalSave(merged, prevRaw, 0, 0);
pf.mergePredictFunLogicalSave(null, prevRaw, merged, 0, 0);
// @ts-expect-error The save boundary supplies parsed numeric amounts.
pf.mergePredictFunLogicalSave(previous, prevRaw, merged, "0", 0);
// @ts-expect-error Raw fields remain unknown until their existing conversion rules run.
const shares: number = result.raw.pfShares;
// @ts-expect-error The common policy requires an existing mutable raw record.
common.finalizeNonPolymarketSave(null, prevRaw, 0, 0);
// @ts-expect-error Previous raw values are read directly by the current policy.
common.mergeOtherProviderLogicalSave(merged, null, 0, 0);
// @ts-expect-error Storage amounts remain numeric.
const textCost: string = result.bet_money;
// @ts-expect-error Logical save policies return synchronously.
const promise: Promise<unknown> = pf.mergePredictFunLogicalSave(previous, prevRaw, merged, 0, 0);
void [commonBoundary, commonReverse, pfBoundary, pfReverse, result, money, cost, shares, textCost, promise];
