/** [changmen 扩展] P0/P1 共用：防止并发双卖同一买单 */
const sellingOrderIds = new Set<string>();

function sellKey(orderId: string): string {
  const id = String(orderId ?? "").trim();
  return /^0x[0-9a-f]{64}$/i.test(id) ? id.toLowerCase() : id;
}

export function isArbAutoSellInFlight(orderId: string): boolean {
  return sellingOrderIds.has(sellKey(orderId));
}

/** @returns false 表示已有飞行中卖出 */
export function beginArbAutoSell(orderId: string): boolean {
  const id = sellKey(orderId);
  if (!id || sellingOrderIds.has(id))
    return false;
  sellingOrderIds.add(id);
  return true;
}

export function endArbAutoSell(orderId: string): void {
  sellingOrderIds.delete(sellKey(orderId));
}
