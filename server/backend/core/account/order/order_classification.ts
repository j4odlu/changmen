import type { OrderKindRow, PredictionOrderFields, PredictionSellMeta } from "./kinds.js";

/**
 * PM / PF / 场馆订单种类判定（读 raw 或 save 入参）。
 * 不写库。由 order_store / link 使用；isPredictionSellForCount 对外 re-export。
 */

export function orderRaw(row: unknown): Record<string, unknown> {
  return (row as OrderKindRow | null | undefined)?.raw && typeof (row as OrderKindRow).raw === "object" && !Array.isArray((row as OrderKindRow).raw)
    ? (row as OrderKindRow).raw as Record<string, unknown>
    : {};
}

export function predictionSellBuyIdFromRaw(row: unknown): string {
  const raw = orderRaw(row);
  const provider = String((row as OrderKindRow | null | undefined)?.provider || "").trim();
  if (provider === "Polymarket" && String(raw.pmSide || "").toLowerCase() === "sell")
    return String(raw.pmBuyOrderId || "").trim();
  if (provider === "PredictFun" && String(raw.pfSide || "").toLowerCase() === "sell")
    return String(raw.pfBuyOrderId || "").trim();
  return "";
}

export function isPredictionBuyRawRow(row: unknown): boolean {
  const raw = orderRaw(row);
  const provider = String((row as OrderKindRow | null | undefined)?.provider || "").trim();
  if (provider === "Polymarket")
    return String(raw.pmSide || "").toLowerCase() !== "sell";
  if (provider === "PredictFun")
    return String(raw.pfSide || "").toLowerCase() !== "sell";
  return false;
}

export function isPredictionSellRawRow(row: unknown): boolean {
  return Boolean(predictionSellBuyIdFromRaw(row));
}

/** 笔数统计用：PM/PF 卖单不计（不论是否挂上买单 id） */
export function isPredictionSellForCount(row: unknown): boolean {
  const raw = orderRaw(row);
  const provider = String((row as OrderKindRow | null | undefined)?.provider || "").trim();
  if (provider === "Polymarket")
    return String(raw.pmSide || "").toLowerCase() === "sell";
  if (provider === "PredictFun")
    return String(raw.pfSide || "").toLowerCase() === "sell";
  return false;
}

/** PM / PF 卖单：side + 父买单 id（save 路径用入参+prevRaw） */
export function predictionSellMetaFromSave(o: unknown, prevRaw: unknown, provider: unknown): PredictionSellMeta {
  const p = String(provider || "").trim();
  if (p === "Polymarket") {
    return {
      isSell: String((o as PredictionOrderFields).pmSide ?? (prevRaw as PredictionOrderFields).pmSide ?? "").toLowerCase() === "sell",
      buyOrderId: String((o as PredictionOrderFields).pmBuyOrderId ?? (prevRaw as PredictionOrderFields).pmBuyOrderId ?? "").trim(),
    };
  }
  if (p === "PredictFun") {
    return {
      isSell: String((o as PredictionOrderFields).pfSide ?? (prevRaw as PredictionOrderFields).pfSide ?? "").toLowerCase() === "sell",
      buyOrderId: String((o as PredictionOrderFields).pfBuyOrderId ?? (prevRaw as PredictionOrderFields).pfBuyOrderId ?? "").trim(),
    };
  }
  return { isSell: false, buyOrderId: "" };
}
