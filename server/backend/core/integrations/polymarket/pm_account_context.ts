import type {PlayerOwnershipFailure} from '../../account/player_ownership.js';
import type {PmClientAccountRow} from './pm_client_helpers.ts';
export type PmOwnedAccountResult = {ok: true; account: PmClientAccountRow} | PlayerOwnershipFailure;
import * as accountStore from "../../account/account_store.js";
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import * as dbStore from "../../db/store.js";
import store from "../../esport-api/store.js";
import { parseBodyField, findPolymarketAccountRow, clobGateway, parseUpstreamJson, pmReadFailure, extractHeartbeatId, extractHeartbeatIdFromError } from "./pm_client_helpers.ts";

export async function resolveOwnedPmAccount(playerId?: unknown, userId?: unknown): Promise<PmOwnedAccountResult> {
  if (!userId)
    return { ok: false, msg: "请先登录" };
  if (playerId == null || String(playerId).trim() === "")
    return { ok: false, msg: "playerId 必填" };
  const owned = await assertPlayerOwnedByUser(playerId, userId);
  if (!owned.ok)
    return owned;
  await dbStore.refreshAccountsFromRdsIfEmpty(userId);
  const row = findPolymarketAccountRow(store.getAccountsForUser(userId), playerId);
  if (!row?.token)
    return { ok: false, msg: "PM 账号不存在或缺少 token" };
  return { ok: true, account: row };
}

export async function syncAccountRowInKv(accountId?: unknown, updates?: unknown, userId?: unknown): Promise<Record<string, unknown> | null> {
  if (userId) return store.updateAccountForUser(userId, accountId, updates, { preserveBalance: true });
  const list = (userId ? store.getAccountsForUser(userId) : accountStore.getAccountsFromKv()).map(row => ({ ...row }));
  const idx = list.findIndex(row => String(row.accountId) === String(accountId));
  if (idx < 0)
    return null;
  list[idx] = { ...list[idx], ...updates as Record<string, unknown>, updateTime: Date.now() };
  return list[idx];
}
