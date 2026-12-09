/** Shared by the UI and API. Use canonical account provider codes; an empty list disables new losses. */
export const moneyLogConfig = Object.freeze({
  lossRecordProviders: Object.freeze(["OB"] as readonly string[]),
});

export function canCreateLossRecord(provider: unknown): boolean {
  const code = String(provider ?? "").trim().toUpperCase();
  return moneyLogConfig.lossRecordProviders.some(value => value.toUpperCase() === code);
}

export function isValidLossAmount(value: unknown): boolean {
  return (typeof value === "number" || (typeof value === "string" && value.trim() !== ""))
    && Number.isFinite(Number(value)) && Number(value) > 0;
}

export const lossRecordRestrictionMessage = moneyLogConfig.lossRecordProviders.length
  ? `暂仅支持 ${moneyLogConfig.lossRecordProviders.join("、")} 平台账号新增黑钱记录`
  : "暂未开放新增黑钱记录";
