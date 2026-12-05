import type {PfUserVenueOrder} from './pf_user_dto.js';
export type PfGetOrdersResult = {ok: false; msg: string} | {ok: true; info: {orders: PfUserVenueOrder[]; refundedCount: number; settledCount: number; playerId: unknown}};
type PfOrderSortView = {createAt?: unknown};
import {loadPfOrdersStrict} from './pf_player_account.js';
import {rdsPfHash, rdsOrderStatus, rdsToMapInput} from './pf_order_row.js';
import {settleResolvedPfOrdersForPlayer} from './pf_exec_settle.js';
import {mapPredictOrderToVenueOrder} from './pf_orders.js';
import {toUserPfVenueOrders} from './pf_user_dto.js';
import {assertPfPlayer, alignPfOrderWithOfficial} from './pf_client_order_helpers.ts';

export async function handlePfGetOrders(body?: unknown, userId?: unknown): Promise<PfGetOrdersResult> {
  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;

  const jwt = String((body as {jwt?: unknown} | null | undefined)?.jwt ?? "").trim();

  try {
    const list = await loadPfOrdersStrict(gate.playerId, userId);
    const orders: PfOrderSortView[] = [];
    let refundedCount = 0;

    for (const rdsRow of list) {
      const hash = rdsPfHash(rdsRow);
      if (!hash) {
        orders.push(mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)));
        continue;
      }

      const st = String(rdsOrderStatus(rdsRow)).toLowerCase();
      if (st === "win" || st === "lose" || st === "reject" || st === "return") {
        orders.push(mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)));
        continue;
      }

      try {
        const aligned = await alignPfOrderWithOfficial(gate.playerId, userId, rdsRow, jwt);
        if (aligned.refunded)
          refundedCount += 1;
        orders.push(aligned.venueOrder as PfOrderSortView);
      }
      catch (err) {
        console.warn("[Pf_GetOrders] hash lookup failed", hash, err);
        orders.push(mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)));
      }
    }

    orders.sort((a, b) => (Number(b.createAt) || 0) - (Number(a.createAt) || 0));

    let settleStats = { settled: 0, wins: 0, losses: 0 };
    try {
      settleStats = await settleResolvedPfOrdersForPlayer(gate.playerId, userId);
      if (settleStats.settled > 0) {
        const refreshed = await loadPfOrdersStrict(gate.playerId, userId);
        orders.length = 0;
        for (const rdsRow of refreshed) {
          orders.push(mapPredictOrderToVenueOrder(null, rdsToMapInput(rdsRow)));
        }
        orders.sort((a, b) => (Number(b.createAt) || 0) - (Number(a.createAt) || 0));
      }
    }
    catch (err) {
      console.warn("[Pf_GetOrders] settle skipped", err);
    }

    return {
      ok: true,
      info: {
        orders: toUserPfVenueOrders(orders),
        refundedCount,
        settledCount: settleStats.settled,
        playerId: gate.playerId,
      },
    };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
