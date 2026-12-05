export type PfSubmitOrderResult = {ok: false; msg: string; info?: {orderId: string; pfOrderHash: string; pfApiOrderId: string; pending: true}} | {ok: true; info: {orderId: string; code: unknown; bookPrice: number; bookOdds: number; playerId: unknown; pending: true}};
type PfSubmitOrderRequest = Partial<Record<'mode' | 'jwt' | 'createOrderBody' | 'marketId' | 'tokenId' | 'orderHash' | 'bookOdds' | 'bookPrice' | 'apiBetMoney' | 'makerUsdt' | 'match' | 'bet' | 'item' | 'feeRateBps', unknown>>;
type PfSignedOrderBody = {data?: {order?: {hash?: unknown} | null} | null};
type PfOrderAck = {data?: {code?: unknown; orderHash?: unknown; orderId?: unknown} | null};
import {PF_MEMBERSHIP_REMOVED_MSG} from '../../account/admin_pf.js';
import {predictFunPost} from './pf_api.js';
import {isPredictFunOrderAccepted} from './pf_order_service.js';
import {upsertPfServerOrder} from './pf_server_order.js';
import {resolvePfOrderLabels} from './pf_order_labels.js';
import {roundUsdt} from './pf_ledger.js';
import {assertSignedOrderMatchesPredictAccount, loadPfPlayerPredictAccount} from './pf_account_bind.js';
import {parseEsportJsonField} from './pf_request_fields.ts';
import {assertPfPlayer} from './pf_client_order_helpers.ts';

export async function handlePfSubmitOrder(body?: unknown, userId?: unknown): Promise<PfSubmitOrderResult> {
  const mode = String((body as PfSubmitOrderRequest | null | undefined)?.mode ?? "").trim();
  if (mode !== "userSigned")
    return { ok: false, msg: PF_MEMBERSHIP_REMOVED_MSG };

  const gate = await assertPfPlayer(body, userId);
  if (!gate.ok)
    return gate;

  const jwt = String((body as PfSubmitOrderRequest | null | undefined)?.jwt ?? "").trim();
  const createOrderBody = parseEsportJsonField((body as PfSubmitOrderRequest | null | undefined)?.createOrderBody) as PfSignedOrderBody | null | undefined;
  if (!jwt)
    return { ok: false, msg: "jwt 必填（用户 Predict Account 鉴权）" };
  if (!createOrderBody || typeof createOrderBody !== "object")
    return { ok: false, msg: "createOrderBody 必填（浏览器已签订单）" };

  const marketId = String((body as PfSubmitOrderRequest | null | undefined)?.marketId ?? "").trim();
  const tokenId = String((body as PfSubmitOrderRequest | null | undefined)?.tokenId ?? "").trim();
  if (!marketId || !tokenId)
    return { ok: false, msg: "marketId / tokenId 必填" };

  try {
    const predictAccount = await loadPfPlayerPredictAccount(gate.playerId);
    const bound = assertSignedOrderMatchesPredictAccount(createOrderBody, predictAccount);
    if (!bound.ok)
      return bound;

    const result = await predictFunPost("/v1/orders", createOrderBody, jwt) as PfOrderAck | null | undefined;
    if (!isPredictFunOrderAccepted(result)) {
      const code = String(result?.data?.code ?? "").trim();
      return {
        ok: false,
        msg: code
          ? `Predict.fun 下单未受理（code: ${code}）`
          : "Predict.fun 下单未受理",
      };
    }

    const pfOrderHash = String(
      (body as PfSubmitOrderRequest | null | undefined)?.orderHash
      ?? createOrderBody?.data?.order?.hash
      ?? result?.data?.orderHash
      ?? "",
    ).trim();
    const pfApiOrderId = String(result?.data?.orderId ?? "").trim();
    const orderId = pfOrderHash || pfApiOrderId;
    const bookOdds = Number((body as PfSubmitOrderRequest | null | undefined)?.bookOdds) || 0;
    const bookPrice = Number((body as PfSubmitOrderRequest | null | undefined)?.bookPrice) || 0;
    const apiBetMoney = Number((body as PfSubmitOrderRequest | null | undefined)?.apiBetMoney) || 0;
    const makerUsdt = Number((body as PfSubmitOrderRequest | null | undefined)?.makerUsdt);
    const stake = roundUsdt(
      Number.isFinite(makerUsdt) && makerUsdt > 0 ? makerUsdt : apiBetMoney,
    );
    const labels = resolvePfOrderLabels({
      marketId,
      tokenId,
      fromClient: {
        match: (body as PfSubmitOrderRequest | null | undefined)?.match,
        bet: (body as PfSubmitOrderRequest | null | undefined)?.bet,
        item: (body as PfSubmitOrderRequest | null | undefined)?.item,
      },
    });
    const pendingRow = {
      orderId,
      provider: "PredictFun",
      match: labels.match,
      bet: labels.bet,
      item: labels.item,
      odds: bookOdds,
      betMoney: stake,
      money: 0,
      status: "Pending",
      createAt: Date.now(),
      pfMarketId: marketId,
      pfTokenId: tokenId,
      pfBookPrice: bookPrice > 0 ? bookPrice : undefined,
      pfNotionalUsdt: stake,
      pfOrderHash,
      pfApiOrderId,
      pfSide: "buy",
      pfSellState: "open",
      pfFeeRateBps: Number((body as PfSubmitOrderRequest | null | undefined)?.feeRateBps) >= 0 ? Number((body as PfSubmitOrderRequest).feeRateBps) : undefined,
      pfUserSigned: true,
    };
    const saved = await upsertPfServerOrder(gate.playerId, [pendingRow], userId);
    if (!saved) {
      return {
        ok: false,
        msg: `官网已受理但落库失败，请用 GetOrder 补齐（orderHash=${pfOrderHash || orderId}）`,
        info: { orderId, pfOrderHash, pfApiOrderId, pending: true },
      };
    }

    return {
      ok: true,
      info: {
        orderId,
        code: result?.data?.code ?? "accepted",
        bookPrice,
        bookOdds,
        playerId: gate.playerId,
        pending: true,
      },
    };
  }
  catch (err) {
    return { ok: false, msg: err instanceof Error ? err.message : String(err) };
  }
}
