import type { PmMatchResult } from "./order_values.js";

/** 订单读写共用的纯字段转换；不依赖 DTO、数据库或场馆服务。 */
export function parseNum(v: unknown, fallback?: number): number;
export function parseNum<T>(v: unknown, fallback: T): number | Exclude<T, undefined>;
export function parseNum<T>(v: unknown, fallback: T | number = 0): number | T {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizePmMatchResult(raw: unknown): PmMatchResult | undefined {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s === "win" || s === "lose" || s === "equal_split" || s === "split")
    return s;
  return undefined;
}
