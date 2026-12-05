export type TelegramSendResult = { ok: true; msg?: never } | { ok: false; msg: string };
export declare function getTelegramBotToken(): string;
export declare function isValidChatId(chatId: unknown): boolean;
export declare function handleSendMessage(body: Record<string, unknown>): Promise<TelegramSendResult>;
