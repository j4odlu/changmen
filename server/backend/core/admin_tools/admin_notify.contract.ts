import type * as telegramEntry from "./telegram.js";
import type * as mirrorEntry from "./client_mirror_notify.js";
import type { TelegramSendResult } from "../esport-api/telegram_send.js";
import * as telegram from "./admin_telegram_service.ts";
import * as mirror from "./client_admin_notify_handler.ts";
const telegramBoundary: typeof telegramEntry = telegram;
const telegramReverse: typeof telegram = telegramBoundary;
const mirrorBoundary: typeof mirrorEntry = mirror;
const mirrorReverse: typeof mirror = mirrorBoundary;
const destination: string = telegram.getAdminChatId();
const enabled: boolean = telegram.isAdminNotifyEnabled();
const formatted: string = telegram.prefixAdminNotifyBody({ toString: () => "raw" }, null);
const result: Promise<TelegramSendResult> = telegram.sendAdminNotify("synthetic", { raw: true }, 0);
const retired: Promise<mirrorEntry.ClientAdminNotifyResult> = mirror.handleClientNotifyAdminTelegram(null, { id: 1 });
async function inspectRetired() {
  const response = await retired;
  if (response.ok) { const skipped: true = response.skipped; return skipped; }
  return response.msg;
}
// @ts-expect-error Notification enablement is a boolean.
const flag: string = enabled;
// @ts-expect-error Notification failures remain part of the result contract.
const successful: Promise<{ ok: true }> = result;
// @ts-expect-error The retired endpoint requires a user argument for its login guard.
mirror.handleClientNotifyAdminTelegram({});
void [telegramBoundary, telegramReverse, mirrorBoundary, mirrorReverse, destination, formatted, result, retired, inspectRetired, flag, successful];
