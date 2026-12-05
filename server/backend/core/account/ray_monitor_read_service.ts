import type { ClientOrderProjection } from "./order/dto.js";

/** [changmen 扩展] 独立 RAY 监控恢复：跨日期未结原单及客户端仍在观察的精确单号。 */
import { fetchOrdersByPlayerStrict } from "@changmen/db";
import { toClientOrder } from "./order/dto.js";

export async function listRayMonitorOrders(playerId: unknown, userId: unknown, orderIds: unknown = []): Promise<ClientOrderProjection[]> {
  if (!Array.isArray(orderIds) || orderIds.length > 1000 || orderIds.some(id => typeof id !== "string" || !id.trim()))
    throw new Error("RAY 监控原单号列表无效");
  // The JS DB facade's JSDoc only lists sinceCreateAt; its implementation also accepts this monitor selector.
  const rows = await fetchOrdersByPlayerStrict(playerId, userId, { rayMonitorOrderIds: orderIds } as Parameters<typeof fetchOrdersByPlayerStrict>[2]);
  return rows.map(toClientOrder);
}
