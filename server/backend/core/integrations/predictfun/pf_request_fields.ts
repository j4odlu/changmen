export type PlayerIdRequirement = {ok: false; msg: string} | {ok: true; playerId: unknown};

export function parseEsportJsonField(raw?: unknown): unknown {
  if (raw == null || raw === "")
    return undefined;
  if (typeof raw === "object")
    return raw;
  const text = String(raw).trim();
  if (!text)
    return undefined;
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      return JSON.parse(text);
    }
    catch {
      return undefined;
    }
  }
  return undefined;
}

export function requirePlayerId(body?: unknown): PlayerIdRequirement {
  const playerId = (body as {playerId?: unknown} | null | undefined)?.playerId;
  if (playerId == null || String(playerId).trim() === "")
    return { ok: false, msg: "playerId 必填" };
  return { ok: true, playerId };
}
