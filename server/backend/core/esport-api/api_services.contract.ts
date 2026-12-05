import type * as dashboardEntry from "./value_bet_service.js";
import type * as telegramEntry from "./telegram_send.js";
import * as dashboard from "./value_bet_dashboard.ts";
import * as telegram from "./telegram_message_service.ts";
const dashboardBoundary: typeof dashboardEntry = dashboard;
const dashboardReverse: typeof dashboard = dashboardBoundary;
const telegramBoundary: typeof telegramEntry = telegram;
const telegramReverse: typeof telegram = telegramBoundary;
const pending: Promise<dashboardEntry.ValueBetDashboard> = dashboard.getValueBetDashboard();
const sent: Promise<telegramEntry.TelegramSendResult> = telegram.handleSendMessage({ chat_id: 7, text: "raw", parse_mode: null });
const valid: boolean = telegram.isValidChatId({ toString: () => "7" });
const token: string = telegram.getTelegramBotToken();
declare const result: dashboardEntry.ValueBetDashboard;
// @ts-expect-error Raw query rows are forwarded without an automatic DTO conversion.
const signals: unknown[] = result.signals;
// @ts-expect-error Stored sharp odds retain their raw representation.
const sharp: number = result.diagnostics.topEdges[0].sharpHome;
// @ts-expect-error Body access remains required once a token is configured.
telegram.handleSendMessage(null);
// @ts-expect-error Dashboard reads remain asynchronous.
const immediate: dashboardEntry.ValueBetDashboard = dashboard.getValueBetDashboard();
void [dashboardBoundary, dashboardReverse, telegramBoundary, telegramReverse, pending, sent, valid, token, signals, sharp, immediate];
