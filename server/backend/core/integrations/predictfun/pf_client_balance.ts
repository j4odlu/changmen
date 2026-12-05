import type {PfBalancePublicationResult} from './pf_balance_publication.ts';
import type {PfSettlementStats} from './pf_exec_settle.js';
export type PfClientSettlementResult = {ok: false; msg: string} | {ok: true; info: PfSettlementStats & {balance: number; totalProfit: number | undefined; unsettle: number | undefined; playerId: unknown}};
import {assertPlayerOwnedByUser} from '../../account/player_ownership.js';
import {publishPfBalanceKnown, resolvePfBalance} from './pf_player_account.js';
import {settleResolvedPfOrdersForPlayer} from './pf_exec_settle.js';
import {assertPfPlayer} from './pf_client_order_helpers.ts';

export async function handlePfRefreshBalance(body?: unknown, userId?: unknown): Promise<PfBalancePublicationResult> {
  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;
  try {
    // 结算不强制 house；卡住卖单补偿依赖 house，会员下线后跳过
    try {
      await settleResolvedPfOrdersForPlayer(gate.playerId, userId);
    }
    catch (err) {
      console.warn("[Pf_RefreshBalance] settle skipped", err);
    }
    const owned = await assertPlayerOwnedByUser(gate.playerId, userId);
    const player = owned.ok ? owned.player : gate.player;
    const balance = await resolvePfBalance(player, userId, gate.playerId);
    // 禁止绝对值 SET：仅同步 KV/统计，避免与并发 debit 竞态把余额写回去
    return await publishPfBalanceKnown(gate.playerId, userId, balance) as PfBalancePublicationResult;
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}

export async function handlePfSettleOpenOrders(body?: unknown, userId?: unknown): Promise<PfClientSettlementResult> {
  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;
  try {
    const stats = await settleResolvedPfOrdersForPlayer(gate.playerId, userId);
    const owned = await assertPlayerOwnedByUser(gate.playerId, userId);
    const player = owned.ok ? owned.player : gate.player;
    const balance = await resolvePfBalance(player, userId, gate.playerId);
    const published = await publishPfBalanceKnown(gate.playerId, userId, balance) as PfBalancePublicationResult;
    return {
      ok: true,
      info: {
        ...stats,
        balance: published.ok ? published.info.balance : balance,
        totalProfit: published.ok ? published.info.totalProfit : undefined,
        unsettle: published.ok ? published.info.unsettle : undefined,
        playerId: gate.playerId,
      },
    };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
