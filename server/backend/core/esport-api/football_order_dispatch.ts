import type { FootballRouteEnvelope, FootballRouteContext } from "./football_order_routes.js";
/**
 * 足球订单 Client_*。禁止进入电竞账号订单分发。
 */
import {
  finalizePodBet,
  listFootballOrders,
  listOpenFootballOrders,
  reservePodBet,
  saveFootballOrder,
} from "../football/football_order_service.js";

const FOOTBALL_ORDER_ACTIONS = new Set([
  "Client_SaveFootballOrder",
  "Client_GetFootballOrders",
  "Client_GetOpenFootballOrders",
  "Client_ReservePodBet",
  "Client_FinalizePodBet",
]);

function ok(info: unknown, msg: unknown = "ok"): FootballRouteEnvelope {
  return { success: 1, msg, info: info ?? null };
}

function fail(msg: unknown): FootballRouteEnvelope {
  return { success: 0, msg, info: null };
}

export function isFootballOrderAction(action: unknown) {
  return FOOTBALL_ORDER_ACTIONS.has(String(action));
}

export async function handleFootballOrderAction(action: unknown, body: unknown, ctx: FootballRouteContext | null | undefined) {
  if (!isFootballOrderAction(action))
    return null;
  if (!ctx?.user)
    return fail("未登录");
  try {
    if (action === "Client_SaveFootballOrder") {
      const saved = await saveFootballOrder(body, ctx.user);
      return saved.ok ? ok(saved.info) : fail(saved.msg);
    }
    if (action === "Client_GetFootballOrders") {
      const listed = await listFootballOrders(ctx.user, body);
      return listed.ok ? ok(listed.info) : fail(listed.msg);
    }
    if (action === "Client_GetOpenFootballOrders") {
      const listed = await listOpenFootballOrders(ctx.user, body);
      return listed.ok ? ok(listed.info) : fail(listed.msg);
    }
    if (action === "Client_ReservePodBet") {
      const reserved = await reservePodBet(body, ctx.user);
      return reserved.ok ? ok(reserved.info) : fail(reserved.msg);
    }
    if (action === "Client_FinalizePodBet") {
      const finalized = await finalizePodBet(body, ctx.user);
      return finalized.ok ? ok(finalized.info) : fail(finalized.msg);
    }
    return fail(`未知足球订单 action: ${action}`);
  }
  catch (err) {
    return fail(err instanceof Error ? err.message : "足球订单失败");
  }
}
