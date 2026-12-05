import type { GtcFill, GtcFinancialOrder } from "@changmen/shared/pm_gtc_order";

/** Internal typed views never replace the original runtime validation of untrusted input. */
interface GtcValidationView {
  executionId: unknown; orderId: string; playerId: number; linkId: number; revision: number; createdAt: number;
  match: string; bet: string; item: string; tokenId: string; conditionId: string;
  buyShares: string; principalUsdc: string; feeUsdc: string; fills: GtcFill[];
  acceptedOrder: unknown; clientMarket: unknown; financial: unknown; status: string;
}
/** Raw optional fields, nulls and fill references are preserved rather than normalized by this boundary. */
export type GtcValidatedResult = Record<string, unknown> & { financial: GtcFinancialOrder };
export interface GtcSaveInput extends Record<string, unknown> {
  playerId?: unknown; orders?: unknown; origins?: unknown; type?: unknown;
}
export type GtcSaveResult = { ok: true; info: true } | { ok: false; msg: unknown };
export interface GtcIncomingOrder extends Record<string, unknown> {
  orderId?: unknown; pmBuyOrderId?: unknown; pfBuyOrderId?: unknown; pmGtcExecutionId?: unknown;
  provider?: unknown; link?: unknown; venueMatchId?: unknown; venueItemId?: unknown; betMoney?: unknown; createAt?: unknown;
}
interface GtcOrderOrigin extends Record<string, unknown> { orderId?: unknown; executionId?: unknown; playerId?: unknown; provider?: unknown }
interface GtcOrderBinding { OrderID: unknown; PlayerID: number; Provider: unknown; LinkID: unknown }
export interface GtcStoredRaw { pmGtcExecutionId?: unknown }

import { normalizeOrderMarketIdentity } from "@changmen/shared/order_market_identity";
import { normalizeGtcAcceptedOrder } from "@changmen/shared/pm_gtc_result";
/** [changmen 扩展] 结果同步与精确财务读取；执行控制及监控过程不写 RDS。 */
import * as db from "@changmen/db";
import { gtcUnits, mergeGtcOrderFacts } from "@changmen/shared/pm_gtc_order";
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import { toClientOrder } from "../../account/order/dto.js";
import * as orderStore from "../../account/order_store.js";
import { verifyOrderExecution } from "../orderMetadata.js";
import { uuid, jsonField } from "./gtc_result_inputs.ts";
export { syncGtcConfirmedResult, readGtcConfirmedResults } from "./gtc_result_transport.ts";
export function validateGtcConfirmedResult(input: unknown, owner: unknown): GtcValidatedResult {
  const allowed = new Set(["status", "acceptedOrder", "clientMarket", "executionId", "orderId", "playerId", "linkId", "createdAt", "revision", "match", "bet", "item", "tokenId", "conditionId", "buyShares", "principalUsdc", "feeUsdc", "fills", "financial"]);
  const fillFields = new Set(["key", "tradeId", "bucket", "role", "shares", "price", "fee", "cost", "status", "updatedAt"]);
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some(key => !allowed.has(key)) || !uuid((input as GtcValidationView).executionId)
    || typeof (input as GtcValidationView).orderId !== "string" || !/^0x[0-9a-f]{64}$/i.test((input as GtcValidationView).orderId)
    || !Number.isSafeInteger((input as GtcValidationView).playerId) || (input as GtcValidationView).playerId <= 0 || !Number.isSafeInteger((input as GtcValidationView).linkId)
    || !Number.isSafeInteger((input as GtcValidationView).revision) || (input as GtcValidationView).revision < 0 || !Number.isFinite((input as GtcValidationView).createdAt) || (input as GtcValidationView).createdAt <= 0
    || [(input as GtcValidationView).match, (input as GtcValidationView).bet, (input as GtcValidationView).item, (input as GtcValidationView).tokenId, (input as GtcValidationView).conditionId].some(value => typeof value !== "string" || value.length > 10000)
    || !Array.isArray((input as GtcValidationView).fills) || (input as GtcValidationView).fills.length > 10000
    || (input as GtcValidationView).fills.some(fill => !fill || Object.keys(fill).some(key => !fillFields.has(key)) || !["CONFIRMED", "FAILED"].includes(fill.status) || (fill.status === "CONFIRMED" && fill.fee == null)))
    throw new Error("GTC 同步只能接收已确认订单结果");
  const acceptedOrder = normalizeGtcAcceptedOrder((input as GtcValidationView).acceptedOrder);
  if ((input as GtcValidationView).acceptedOrder != null && !acceptedOrder) throw new Error("GTC 受理原单信息无效");
  if (!(input as GtcValidationView).fills.length && !acceptedOrder) throw new Error("GTC 零成交意向不能建立订单");
  if (new Set((input as GtcValidationView).fills.map(fill => fill.key)).size !== (input as GtcValidationView).fills.length) throw new Error("GTC 成交明细重复");
  const totals = mergeGtcOrderFacts({ plan: { orderHash: (input as GtcValidationView).orderId, shares: (input as GtcValidationView).buyShares },
    submit: "accepted", orderId: (input as GtcValidationView).orderId, pmAuthorized: true, cancel: null, fills: {}, order: null,
    matched: "0", principal: "0", fee: "0", open: null, terminal: false, complete: false, observedAt: 0, error: "" },
  { order: null, fills: (input as GtcValidationView).fills, complete: true, observedAt: 0 });
  if (totals.matched !== (input as GtcValidationView).buyShares || totals.principal !== (input as GtcValidationView).principalUsdc || totals.fee !== (input as GtcValidationView).feeUsdc
    || totals.error.split("；").some(error => error && error !== ""))
    throw new Error("GTC 已确认成交明细与结果不一致");
  const financial = db.resolveGtcFinancialOrder({ ...totals, orderId: (input as GtcValidationView).orderId, complete: true }, (input as GtcValidationView).financial);
  if (!financial || (financial.pmShares === 0 && !acceptedOrder && !(input as GtcValidationView).fills.some(fill => fill.status === "FAILED")))
    throw new Error("GTC 零成交意向不能建立财务订单");
  if (acceptedOrder && gtcUnits((input as GtcValidationView).buyShares) > gtcUnits(acceptedOrder.shares))
    throw new Error("GTC 已确认成交超过原单累计量");
  if ((input as GtcValidationView).status != null && (!["None", "Return"].includes((input as GtcValidationView).status) || ((input as GtcValidationView).status === "Return" && financial.pmShares !== 0)))
    throw new Error("GTC 退单状态只适用于零成交订单");
  const clientMarket = normalizeOrderMarketIdentity((input as GtcValidationView).clientMarket);
  if ((input as GtcValidationView).clientMarket != null && !clientMarket) throw new Error("GTC 合场盘口身份无效");
  return { ...input, financial, ...(acceptedOrder ? { acceptedOrder } : {}), ...(clientMarket ? { clientMarket } : {}) };
}
/** [changmen 扩展] 已确认对侧原单和卖单仍走原订单合并器，身份由客户端持久原单提供。 */
export async function saveClientGtcOrders(body: GtcSaveInput, owner: unknown): Promise<GtcSaveResult> {
  const playerId = Number(body.playerId);
  const owned = await assertPlayerOwnedByUser(playerId, owner);
  if (!owned.ok) return owned;
  let rows: GtcIncomingOrder[];
  try { rows = JSON.parse((body.orders as string) || "[]"); } catch { return { ok: false, msg: "GTC orders JSON 无效" }; }
  let origins: GtcOrderOrigin[];
  try { origins = jsonField(body.origins, "origins") as GtcOrderOrigin[]; }
  catch (error) { return { ok: false, msg: (error as { message: unknown }).message }; }
  if (!Array.isArray(rows) || !Array.isArray(origins) || origins.length !== rows.length
    || rows.some(row => !row || typeof row !== "object" || Array.isArray(row))
    || origins.some(origin => !origin || typeof origin !== "object" || Array.isArray(origin)))
    return { ok: false, msg: "GTC 原单结果身份缺失" };
  const existing = await db.fetchOrdersByPlayerOrderIdsStrict(playerId, owner, rows.flatMap(row => [row.orderId, row.pmBuyOrderId ?? row.pfBuyOrderId].filter(Boolean)));
  const bindings: GtcOrderBinding[] = [];
  for (const row of rows) {
    const origin = origins.find(anchor => anchor.orderId === (row.pmBuyOrderId ?? row.pfBuyOrderId ?? row.orderId)
      && anchor.executionId === row.pmGtcExecutionId && anchor.playerId === playerId && anchor.provider === row.provider);
    if (!origin || !uuid(origin.executionId) || row.provider === "PredictFun" || row.provider !== owned.player?.provider)
      return { ok: false, msg: "GTC 原单结果账号或执行身份无效" };
    const known = existing.find(old => String(old.order_id).toLowerCase() === String(origin.orderId).toLowerCase());
    if (((known?.raw as GtcStoredRaw | null | undefined)?.pmGtcExecutionId && (known!.raw as GtcStoredRaw).pmGtcExecutionId !== origin.executionId)
      || (row.provider === "Polymarket" && (known?.raw as GtcStoredRaw | null | undefined)?.pmGtcExecutionId !== origin.executionId))
      return { ok: false, msg: "GTC 原单结果身份冲突或买单尚未同步" };
    if (row.provider !== "Polymarket" && known && !(known.raw as GtcStoredRaw | null | undefined)?.pmGtcExecutionId
      && db.isConfirmedClientBindLink(Number(known.link)) && Number(known.link) !== Number(row.link)) {
      const placeholder = db.isCreateAtPlaceholderLink(known.link, known.create_at)
        || db.isBackendBindPlaceholderLink(known.link, known.create_at)
        || db.isInsertTimePlaceholderLink(known.link, known.create_at) || db.isHashLink(known.link);
      if (!placeholder || !Number.isSafeInteger(row.link) || !row.link)
        return { ok: false, msg: "GTC 对侧原单已属于其他 Link，禁止自动改绑" };
      bindings.push({ OrderID: known.order_id, PlayerID: playerId, Provider: row.provider, LinkID: row.link });
    }
    verifyOrderExecution(row, origin.executionId);
  }
  // 普通合并器保护已有 Link；先沿用精确绑单入口修正占位，保存失败仍可由正常同步重试。
  if (bindings.length && !await orderStore.saveOrderBind(bindings, owner))
    return { ok: false, msg: "GTC 对侧原单关联失败，等待订单同步重试" };
  const saved = await orderStore.saveOrder(playerId, rows, owner, body.type || "");
  return saved ? { ok: true, info: true } : { ok: false, msg: "GTC 保存订单失败" };
}
