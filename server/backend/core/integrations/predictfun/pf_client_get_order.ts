import type {PfUserGetOrderInfo} from './pf_user_dto.js';
export type PfGetOrderResult = {ok: false; msg: string} | {ok: true; info: PfUserGetOrderInfo};
type PfGetOrderRequest = {orderId?: unknown; hash?: unknown; jwt?: unknown};
import {assertPfPlayer, alignPfOrderWithOfficial} from './pf_client_order_helpers.ts';
import {retryPendingPfLedgerCredits, loadPfOrdersStrict} from './pf_player_account.js';
import {findPfOrderInList} from './pf_order_row.js';
import {toUserPfGetOrderInfo} from './pf_user_dto.js';

export async function handlePfGetOrder(body?: unknown, userId?: unknown): Promise<PfGetOrderResult> {
  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;

  const orderId = String((body as PfGetOrderRequest | null | undefined)?.orderId ?? (body as PfGetOrderRequest | null | undefined)?.hash ?? "").trim();
  if (!orderId)
    return { ok: false, msg: "orderId 必填" };

  try {
    try {
      await retryPendingPfLedgerCredits(gate.playerId, userId);
    }
    catch (err) {
      console.warn("[Pf_GetOrder] pending credit retry skipped", err);
    }

    const list = await loadPfOrdersStrict(gate.playerId, userId);
    const rdsRow = findPfOrderInList(list, orderId);
    if (!rdsRow)
      return { ok: false, msg: "订单不存在或不属于当前账号" };

    const aligned = await alignPfOrderWithOfficial(
      gate.playerId,
      userId,
      rdsRow,
      String((body as PfGetOrderRequest | null | undefined)?.jwt ?? "").trim(),
    );

    return {
      ok: true,
      info: toUserPfGetOrderInfo({
        orderId: (aligned.venueOrder as {orderId?: unknown}).orderId || orderId,
        found: aligned.found,
        settlement: aligned.settlement,
        order: aligned.venueOrder,
        refunded: aligned.refunded,
      }),
    };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
