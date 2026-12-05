export interface GtcSnapshotInput {
  plan?: { source?: unknown; otherProvider?: unknown; otherPlayerId?: unknown; originalPmLeg?: unknown; shares?: unknown } | null;
  revision?: unknown;
  matched?: unknown;
  open?: unknown;
  order?: { status?: unknown } | null;
  submit?: unknown;
  principal?: unknown;
  fee?: unknown;
  complete?: unknown;
  observedAt?: unknown;
}
export interface GtcOrderSnapshot {
  version: 1;
  timeInForce: "GTC";
  executionRevision: unknown;
  requestedShares: unknown;
  cumulativeMatchedShares: unknown;
  openShares: unknown;
  officialStatus: unknown;
  submitState: unknown;
  principalUsdc: unknown;
  feeUsdc: unknown;
  factsComplete: unknown;
  observedAt: unknown;
}

/** [changmen 扩展] 已有财务写入的附加快照；不作为下单、授权、补单或监控的输入。 */
const traditionalProviders = new Set(["OB", "RAY", "IA", "SABA", "PB", "HG"]);

export function gtcOrderSnapshot(row: GtcSnapshotInput): GtcOrderSnapshot | undefined {
  const plan = row.plan;
  // 仅识别原计划明确的自动 PM GTC＋传统场馆；未知组合保持旧处理。
  if (!plan || plan.source != null || !traditionalProviders.has(plan.otherProvider as string)
    || !Number.isSafeInteger(plan.otherPlayerId) || (plan.otherPlayerId as number) <= 0
    || !["A", "B"].includes(plan.originalPmLeg as string))
    return;
  return {
    version: 1,
    timeInForce: "GTC",
    executionRevision: row.revision ?? null,
    requestedShares: plan.shares ?? null,
    cumulativeMatchedShares: row.matched ?? null,
    openShares: row.open ?? null,
    officialStatus: row.order?.status ?? null,
    submitState: row.submit ?? null,
    principalUsdc: row.principal ?? null,
    feeUsdc: row.fee ?? null,
    factsComplete: row.complete ?? null,
    observedAt: row.observedAt ?? null,
  };
}
