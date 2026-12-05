import type {PfUserBalanceInfo} from './pf_user_dto.js';
export type PfBalancePublicationResult = {ok: false; msg: string} | {ok: true; info: PfUserBalanceInfo};
import * as accountStore from '../../account/account_store.js';
import {roundUsdt, summarizePfOrders} from './pf_ledger.js';
import {toUserPfBalanceInfo} from './pf_user_dto.js';
import {syncAccountRowInKv} from './pf_account_balance_cache.ts';
import {loadPfOrders} from './pf_player_order_reads.ts';

/** @deprecated Existing legacy absolute balance SET; user paths must not use. */
export async function publishPfBalance(playerId?: unknown, userId?: unknown, balance?: unknown): Promise<PfBalancePublicationResult> {
  const bal = roundUsdt(balance);
  await accountStore.updatePlayerBalance(playerId, bal, userId);
  return publishPfBalanceKnown(playerId, userId, bal);
}

export async function publishPfBalanceKnown(playerId?: unknown, userId?: unknown, balance?: unknown): Promise<PfBalancePublicationResult> {
  const orders = await loadPfOrders(playerId, userId);
  const stats = summarizePfOrders(orders);
  const bal = roundUsdt(balance);
  // KV 仍更新侧栏需要的统计；HTTP 回包不整行 ACCOUNT（中转只回账本字段）
  const synced = await syncAccountRowInKv(playerId, {
    balance: bal,
    credit: 0,
    currency: "USDT",
    totalProfit: stats.settledPnl,
    unsettle: stats.unsettle,
    orderCount: stats.orderCount,
  }, userId);

  if (!synced)
    return { ok: false, msg: "PF 账号不存在" };
  return {
    ok: true,
    info: toUserPfBalanceInfo({
      accountId: Number(playerId),
      balance: (synced as {balance?: unknown}).balance,
      currency: "USDT",
      totalProfit: stats.settledPnl,
      unsettle: stats.unsettle,
      orderCount: stats.orderCount,
      settledPnl: stats.settledPnl,
      openStake: stats.openStake,
    }),
  };
}
