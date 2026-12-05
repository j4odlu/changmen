export type PfSubmitSellResult = {ok: false; msg: string} | {ok: true; info: unknown};
type PfSubmitSellRequest = Partial<Record<'mode' | 'buyOrderId' | 'jwt' | 'createOrderBody' | 'orderHash' | 'bookPrice' | 'bookOdds' | 'proceedsUsdt', unknown>>;
import {PF_MEMBERSHIP_REMOVED_MSG} from '../../account/admin_pf.js';
import {executePfUserSignedSell} from './pf_exec_user_sell.js';
import {parseEsportJsonField} from './pf_request_fields.ts';
import {assertPfPlayer} from './pf_client_order_helpers.ts';

export async function handlePfSubmitSell(body?: unknown, userId?: unknown): Promise<PfSubmitSellResult> {
  const mode = String((body as PfSubmitSellRequest | null | undefined)?.mode ?? "").trim();
  if (mode !== "userSigned")
    return { ok: false, msg: PF_MEMBERSHIP_REMOVED_MSG };

  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;

  const buyOrderId = String((body as PfSubmitSellRequest | null | undefined)?.buyOrderId ?? "").trim();
  if (!buyOrderId)
    return { ok: false, msg: "buyOrderId 必填" };

  try {
    const info = await executePfUserSignedSell({
      playerId: gate.playerId,
      userId,
      buyOrderId,
      jwt: String((body as PfSubmitSellRequest | null | undefined)?.jwt ?? "").trim(),
      createOrderBody: parseEsportJsonField((body as PfSubmitSellRequest | null | undefined)?.createOrderBody),
      orderHash: (body as PfSubmitSellRequest | null | undefined)?.orderHash,
      bookPrice: (body as PfSubmitSellRequest | null | undefined)?.bookPrice,
      bookOdds: (body as PfSubmitSellRequest | null | undefined)?.bookOdds,
      proceedsUsdt: (body as PfSubmitSellRequest | null | undefined)?.proceedsUsdt,
    });
    return { ok: true, info };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
