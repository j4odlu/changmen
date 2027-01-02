import type { MoneyRiskLog } from "@/shared/moneyRisk";
import type { ChatMessageRow, UserListRow } from "@/types/esport";
import type { OrderRow } from "@/types/order";
import { post, unwrap } from "@/api/client";

export interface PlayerOrdersInfo {
  logs: MoneyRiskLog[];
  orders: OrderRow[];
}

export async function getPlayerOrder(body: Record<string, unknown>) {
  return unwrap(await post<PlayerOrdersInfo>("Client_GetPlayerOrder", body));
}

/** 仅取待核对卖单对应的原买单。旧服务端忽略新参数时也不展开历史和流水。 */
export async function getPmSellParents(playerId: number, pmSellParentIds: string[]): Promise<OrderRow[]> {
  const { orders } = await getPlayerOrder({ playerId, pmSellParentIds, includeLogs: false, sinceCreateAt: Date.now() });
  return orders;
}

export async function getUsers() {
  return unwrap(await post<UserListRow[]>("Client_GetUsers"));
}

export async function getChatHistory(body: Record<string, unknown> = {}) {
  return unwrap(await post<ChatMessageRow[]>("Client_GetChatHistory", body));
}

/** [A8 可证实] Vt.saveLog(title, data) → Client_SaveUserLog */
export async function saveUserLog(title: string, data?: unknown) {
  const payload = {
    title: String(title),
    data: typeof data === "string" ? data : JSON.stringify(data ?? ""),
  };
  return unwrap(await post<boolean>("Client_SaveUserLog", payload));
}

export async function sendMessage(body: Record<string, unknown>) {
  return unwrap(await post<boolean>("SendMessage", body));
}

/** [changmen 扩展] 将已合成的 Telegram 文案抄送服务端管理员频道（chat_id 仅服务端） */
export async function notifyAdminTelegram(text: string, notifyType = "下单提醒") {
  return unwrap(await post<boolean>("Client_NotifyAdminTelegram", {
    text,
    notifyType,
  }));
}
