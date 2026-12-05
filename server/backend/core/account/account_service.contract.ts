import type * as entry from "./account_service.js";
import * as native from "./client_account_service.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const save: Promise<entry.AccountServiceResult> = native.handleSaveAccounts(Object.freeze([{ accountId: 7, provider: "OB" }]), "u");
const sport: Promise<entry.AccountServiceResult> = native.handleSaveSportAccount(null, "u");
const orders: Promise<entry.AccountServiceResult> = native.handleGetPlayerOrder({ playerId: "7", includeLogs: false }, "u");
const data: entry.AccountServiceResult = native.handleGetData("ACCOUNT", "u");
const users: entry.AccountServiceResult = native.handleGetUsers();
const pf: boolean = native.isPredictFunClientSaveOrderRequest(null, [], { provider: "PredictFun" });
const page = native.emptyPage();
const count: number = page.total;
declare const result: entry.AccountServiceResult;
// @ts-expect-error Error payloads are forwarded without runtime conversion.
const message: string = result.msg;
// @ts-expect-error Returned info must be narrowed before reading fields.
const list: unknown[] = result.info.list;
// @ts-expect-error Account writes remain asynchronous.
const immediate: entry.AccountServiceResult = native.handleSaveAccounts([], "u");
// @ts-expect-error This handler still reads its required body directly.
native.handleUpdateBalance(null, "u");
void [boundary, reverse, save, sport, orders, data, users, pf, count, message, list, immediate];
