import type { EmptyObjectValue } from "./user_kv.js";
/** UI 通过 Client_GetData 读取的 KV 键：数组类需直接返回 []，对象类需 spread 为 { success, msg, ...fields } */
export const ARRAY_KEYS = new Set<unknown>(["ACCOUNT", "PROXY", "GoogleCode", "Wallet"]);
export const OBJECT_KEYS = new Set<unknown>(["USERCONFIG", "Follow", "Message", "CollectConfig", "Extensions"]);

export function isArrayKey(key: unknown) {
  return ARRAY_KEYS.has(key);
}

export function isObjectKey(key: unknown) {
  return OBJECT_KEYS.has(key);
}

export function emptyDirectValue(key: unknown): unknown[] | EmptyObjectValue | null {
  if (isArrayKey(key))
    return [];
  if (isObjectKey(key))
    return { success: 1, msg: "ok" };
  return null;
}

export function wrapObjectDirect(parsed: unknown): unknown {
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    return { success: 1, msg: "ok", ...parsed };
  }
  return parsed;
}
