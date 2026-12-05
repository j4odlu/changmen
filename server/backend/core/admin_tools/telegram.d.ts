import type { TelegramSendResult } from "../esport-api/telegram_send.js";
export function getAdminChatId(): string;
export function isAdminNotifyEnabled(): boolean;
export function prefixAdminNotifyBody(text: unknown, notifyType?: unknown): string;
export function sendAdminNotify(text: unknown, parseMode?: unknown, notifyType?: unknown): Promise<TelegramSendResult>;
