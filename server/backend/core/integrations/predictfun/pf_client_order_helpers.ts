import type {OwnedPlayer} from '../../account/player_ownership.js';
import type {PfOrderSettlement} from './pf_orders.js';
export type PfClientPlayerGate = {ok: false; msg: string} | {ok: true; playerId: unknown; player: OwnedPlayer | undefined};
export interface PfClientOrderAlignment {venueOrder: unknown; refunded: boolean; settlement: PfOrderSettlement; found: boolean}
import {assertPlayerOwnedByUser, isPredictFunPlayerRow} from '../../account/player_ownership.js';
import {loadPfOrdersStrict} from './pf_player_account.js';
import {findPfOrderInList, rdsOrderKey, rdsPfHash, rdsToMapInput} from './pf_order_row.js';
import {syncOfficialOrderToRds, lookupOfficialOrder} from './pf_sync_official.js';
import {mapPredictOrderToVenueOrder} from './pf_orders.js';
import {executePfUserSignedSell} from './pf_exec_user_sell.js';
import {isPfSellClosing} from './pf_lifecycle.js';
import {requirePlayerId} from './pf_request_fields.ts';

export async function assertPfPlayer(body?: unknown, userId?: unknown): Promise<PfClientPlayerGate> {
  if (!userId)
    return { ok: false, msg: "请先登录" };

  const pid = requirePlayerId(body);
  if (!pid.ok)
    return pid;

  const owned = await assertPlayerOwnedByUser(pid.playerId, userId);
  if (!owned.ok)
    return owned;

  if (!isPredictFunPlayerRow(owned.player))
    return { ok: false, msg: `playerId ${pid.playerId} 不是 PredictFun 账号` };

  return { ok: true, playerId: pid.playerId, player: owned.player };
}

export async function alignPfOrderWithOfficial(playerId?: unknown, userId?: unknown, rdsRow?: unknown, jwt?: unknown): Promise<PfClientOrderAlignment> {
  const orderKey = rdsOrderKey(rdsRow) || rdsPfHash(rdsRow);

  // 卖出确认中：与旧 house resume_closing 同语义，只是 JWT 换成用户的
  if (isPfSellClosing(rdsRow)) {
    if (!jwt) {
      return {
        venueOrder: mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)),
        refunded: false,
        settlement: "timeout",
        found: false,
      };
    }
    try {
      await executePfUserSignedSell({
        playerId,
        userId,
        buyOrderId: orderKey,
        jwt,
      });
      const refreshed = await loadPfOrdersStrict(playerId, userId);
      const closed = findPfOrderInList(refreshed, orderKey) ?? rdsRow;
      return {
        venueOrder: mapPredictOrderToVenueOrder(null, rdsToMapInput(closed)),
        refunded: false,
        settlement: "filled",
        found: true,
      };
    }
    catch (err) {
      console.warn("[Pf] sell closing resume", orderKey, err);
      return {
        venueOrder: mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)),
        refunded: false,
        settlement: "timeout",
        found: false,
      };
    }
  }

  const official = await lookupOfficialOrder(rdsRow, orderKey, { jwt });
  if (!official) {
    return {
      venueOrder: mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)),
      refunded: false,
      settlement: "timeout",
      found: false,
    };
  }

  const synced = await syncOfficialOrderToRds(playerId, userId, rdsRow, official);
  return {
    venueOrder: synced.venueOrder,
    refunded: synced.refunded,
    settlement: synced.settlement,
    found: true,
  };
}
