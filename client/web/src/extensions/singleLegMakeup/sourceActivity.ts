import type { OrderRow } from "@/types/order";
import { isPmManualSellInFlight } from "@/stores/account/pmManualSell";
import { isPfManualSellInFlight } from "@/stores/account/pfManualSell";

/** [changmen 扩展] 只读既有卖出状态，不修改卖出流程或建立交易锁。 */
export function isSourceBeingSold(row: Pick<OrderRow, "Type" | "OrderID">): boolean {
  return row.Type === "Polymarket" ? isPmManualSellInFlight(row.OrderID)
    : row.Type === "PredictFun" ? isPfManualSellInFlight(row.OrderID) : false;
}
