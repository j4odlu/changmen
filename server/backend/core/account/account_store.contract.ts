import type * as entry from "./account_store.js";
import * as native from "./account_storage_service.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const created: Promise<entry.CreatedTagPlayer | null> = native.createTagPlatform("OB", "name", "u", { provider: "OB", venueMemberId: "m" });
const player: Promise<entry.StoredPlayerDisplay | null> = native.getPlayer("7");
const money: Promise<entry.MoneyLogDto | null> = native.saveMoneyLog({ Type: "Withdraw", Money: "7", CreateAt: Infinity }, "u");
const page: Promise<entry.MoneyLogPage> = native.listMoneyLogs(7, "2", "2", "u");
const debit: Promise<unknown> = native.debitPlayerBalance(7, "8", "u");
const deleted: Promise<boolean> = native.deletePlayer(7, "reason", "u");
const seed: Promise<void> = native.ensureSeed();
const legacy: never[] = native.getAccountsFromKv();
declare const display: entry.StoredPlayerDisplay;
declare const log: entry.MoneyLogDto;
const alias: number = log.Money;
const auto: 0 | 1 = log.IsAuto;
// @ts-expect-error Raw player balance is forwarded without conversion.
const balance: number = display.totalBalance;
// @ts-expect-error Raw log type is retained without string normalization.
const type: string = log.Type;
// @ts-expect-error Money log save reads a required payload directly.
native.saveMoneyLog(null, "u");
// @ts-expect-error Financial ports remain asynchronous.
const immediate: boolean = native.debitPlayerBalance(7, 8, "u");
// @ts-expect-error No null options guard is added during account creation.
native.createTagPlatform("OB", "name", "u", null);
void [boundary, reverse, created, player, money, page, debit, deleted, seed, legacy, alias, auto, balance, type, immediate];
