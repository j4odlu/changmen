import type {PfPlayerOrderRow} from './pf_player_account.js';
import * as sb from '@changmen/db';
import {mapPfOrderRows} from './pf_player_order_projection.ts';

export async function loadPfOrders(playerId?: unknown, userId?: unknown): Promise<PfPlayerOrderRow[]> {
  const rows = await sb.fetchOrdersByPlayer(playerId, userId);
  return mapPfOrderRows(rows);
}

export async function loadPfOrdersStrict(playerId?: unknown, userId?: unknown): Promise<PfPlayerOrderRow[]> {
  const rows = await sb.fetchOrdersByPlayerStrict(playerId, userId);
  return mapPfOrderRows(rows);
}
