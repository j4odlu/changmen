type QueryEnvelope = {data?: unknown} | null | undefined;
type OrderListQuery = {status?: unknown; first?: unknown; after?: unknown};

import { predictFunGetAuth } from "./pf_api.js";
import { fetchPredictFunHouseOrderJwt } from "./pf_house_session.js";



/**
 * GET /v1/orders/{hash}
 * @returns {Promise<object|null>} OrderData 或 null（404）
 */
export async function fetchPredictOrderByHash(hash?: unknown, jwt?: unknown): Promise<unknown> {
  const key = String(hash ?? "").trim();
  if (!key)
    return null;
  try {
    const res = await predictFunGetAuth(`/v1/orders/${encodeURIComponent(key)}`, jwt) as QueryEnvelope;
    return res?.data ?? null;
  }
  catch (err) {
    if (Number((err as {status?: unknown} | null | undefined)?.status) === 404)
      return null;
    throw err;
  }
}


/**
 * GET /v1/orders?status=OPEN|FILLED
 * @returns {Promise<object[]>}
 */
export async function fetchPredictOrdersList({ status, first = "50", after }: OrderListQuery = {}, jwt?: unknown): Promise<unknown[]> {
  const qs = new URLSearchParams();
  if (status)
    qs.set("status", String(status));
  if (first)
    qs.set("first", String(first));
  if (after)
    qs.set("after", String(after));
  const path = qs.toString() ? `/v1/orders?${qs}` : "/v1/orders";
  const res = await predictFunGetAuth(path, jwt) as QueryEnvelope;
  return Array.isArray(res?.data) ? res.data : [];
}


/** house JWT 下按 hash 查单 */
export async function fetchHousePredictOrderByHash(hash?: unknown): Promise<unknown> {
  const { jwt } = await fetchPredictFunHouseOrderJwt();
  return fetchPredictOrderByHash(hash, jwt);
}
