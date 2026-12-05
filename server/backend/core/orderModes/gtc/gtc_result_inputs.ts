export const uuid: (value: unknown) => boolean = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

// [changmen 扩展] 浏览器沿用 A8 表单协议，嵌套字段是 JSON 字符串；仅在 GTC 边界解码一次。
export function jsonField(value: unknown, name: unknown): unknown {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); }
  catch { throw new Error(`GTC ${name} JSON 无效`); }
}
