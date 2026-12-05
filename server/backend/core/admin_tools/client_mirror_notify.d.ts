export type ClientAdminNotifyResult = { ok: true; skipped: true; msg?: never } | { ok: false; msg: string };
export function handleClientNotifyAdminTelegram(body: unknown, user: unknown): Promise<ClientAdminNotifyResult>;
