type LookupOrderRow = {pfSellState?: unknown; PfSellState?: unknown; pfSellOrderId?: unknown; PfSellOrderId?: unknown};

import {isPfUserSignedOrder} from './pf_lifecycle.js';
import {rdsPfHash, rdsPfApiOrderId} from './pf_order_row.js';
import {fetchHousePredictOrderResolved, fetchPredictOrderByHash} from './pf_orders.js';

export async function lookupOfficialOrder(rdsRow?: unknown, orderId?: unknown, opts: unknown = {}): Promise<unknown> {
  const jwt = String((opts as {jwt?: unknown} | null | undefined)?.jwt ?? "").trim();
  const sellState = String((rdsRow as LookupOrderRow | null | undefined)?.pfSellState ?? (rdsRow as LookupOrderRow | null | undefined)?.PfSellState ?? "").trim().toLowerCase();
  const sellHash = String((rdsRow as LookupOrderRow | null | undefined)?.pfSellOrderId ?? (rdsRow as LookupOrderRow | null | undefined)?.PfSellOrderId ?? "").trim();
  // closing 查卖单；否则查买单（与旧 house 一致）
  const hash = (sellState === "closing" && sellHash)
    ? sellHash
    : (rdsRow ? (rdsPfHash(rdsRow) || orderId) : orderId);

  // 有用户 jwt：只走 REST（等同旧 house 的 Get-by-hash，换钥匙）
  if (jwt) {
    let official = await fetchPredictOrderByHash(hash, jwt);
    if (official)
      return official;
    const apiId = rdsRow ? rdsPfApiOrderId(rdsRow) : "";
    if (apiId && apiId !== hash)
      official = await fetchPredictOrderByHash(apiId, jwt);
    return official;
  }

  // 自签单必须带 jwt；无 jwt 时不要用 house 钥匙去查
  if (isPfUserSignedOrder(rdsRow))
    return null;

  // 仅历史 house 中转单：仍可用 house JWT + wallet hint
  let official = await fetchHousePredictOrderResolved(hash);
  if (official)
    return official;
  const apiId = rdsRow ? rdsPfApiOrderId(rdsRow) : "";
  if (apiId && apiId !== hash)
    official = await fetchHousePredictOrderResolved(apiId);
  return official;
}
