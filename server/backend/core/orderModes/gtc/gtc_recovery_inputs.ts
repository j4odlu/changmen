import { GTC_RECOVERY_KNOWN_LIMIT, gtcRecoveryFinancialKey } from "@changmen/shared/pm_gtc_recovery";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function decode(value: unknown): unknown {
  try { return typeof value === "string" ? JSON.parse(value) : value; }
  catch { throw new Error("GTC 恢复参数无效"); }
}

export function boolean(value: unknown, fallback: unknown = false): boolean {
  const parsed = value == null ? fallback : decode(value);
  if (typeof parsed !== "boolean")
    throw new Error("GTC 恢复开关无效");
  return parsed;
}

export function identities(value: unknown, limit: number): Array<string | undefined> {
  const ids = decode(value ?? []);
  if (!Array.isArray(ids) || ids.length > limit || ids.some(id => typeof id !== "string" || !uuid.test(id)))
    throw new Error("GTC 恢复身份无效");
  return [...new Set((ids as string[]).map(id => id.toLowerCase()))];
}

export function dictionary(value: unknown, valid: (item: unknown) => unknown): Record<string, unknown> {
  const known = decode(value ?? {});
  if (!known || typeof known !== "object" || Array.isArray(known) || Object.keys(known).length > GTC_RECOVERY_KNOWN_LIMIT
    || Object.entries(known as Record<string, unknown>).some(([id, item]) => !uuid.test(id) || !valid(item))) {
    throw new Error("GTC 恢复已知数据无效");
  }
  return Object.fromEntries(Object.entries(known as Record<string, unknown>).map(([id, item]) => [id.toLowerCase(), item]));
}
