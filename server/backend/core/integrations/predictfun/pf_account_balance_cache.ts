type CachedAccount = Record<string, unknown>;
type PlayerBalanceView = {totalBalance?: unknown; credit?: unknown};
import * as accountStore from '../../account/account_store.js';
import store from '../../esport-api/store.js';
import {roundUsdt} from './pf_ledger.js';

export async function syncAccountRowInKv(accountId?: unknown, updates?: unknown, userId?: unknown): Promise<unknown> {
  if (userId) return store.updateAccountForUser(userId, accountId, updates, { preserveBalance: true });
  const list = userId ? store.getAccountsForUser(userId) : accountStore.getAccountsFromKv() as CachedAccount[];
  const idx = list.findIndex(row => String(row.accountId) === String(accountId));
  if (idx < 0)
    return null;
  list[idx] = { ...list[idx], ...(updates as object), updateTime: Date.now() };
  return list[idx];
}

export async function resolvePfBalance(player?: unknown, userId?: unknown, playerId?: unknown): Promise<number> {
  let bal = roundUsdt((player as PlayerBalanceView | null | undefined)?.totalBalance);
  const legacyCredit = roundUsdt((player as PlayerBalanceView | null | undefined)?.credit);
  if (bal === 0 && legacyCredit > 0) {
    await accountStore.updatePlayerBalance(playerId, legacyCredit, userId);
    await syncAccountRowInKv(playerId, {
      balance: legacyCredit,
      credit: 0,
      currency: "USDT",
    }, userId);
    return legacyCredit;
  }
  return bal;
}
