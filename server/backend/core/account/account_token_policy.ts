/** 客户端 toJSON 省略 token 时，保留库里已有凭证，避免整包 SaveData 把 Stake session 写成空 */
export function preserveStoredAccountToken(incoming: unknown, stored: unknown): Record<string, unknown> {
  const next: Record<string, unknown> = incoming && typeof incoming === "object" ? { ...incoming } : {};
  const hasToken = Object.prototype.hasOwnProperty.call(next, "token")
    || Object.prototype.hasOwnProperty.call(next, "Token");
  if (hasToken)
    return next;
  const prev = stored && typeof stored === "object" ? ((stored as Record<string, unknown>).token ?? (stored as Record<string, unknown>).Token) : undefined;
  if (prev != null && String(prev).trim())
    next.token = prev;
  return next;
}
