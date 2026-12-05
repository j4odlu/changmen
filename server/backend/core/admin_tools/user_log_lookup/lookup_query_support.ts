/// <reference path="../../../../../rds/lookup_query_contracts.d.ts" />
import type { LookupQueryUser, LookupObservationQuery } from "@changmen/db";
import type { DirectObservationResult, ObservationSummary } from "./payload.js";
export interface LookupUserOptions { userId?: unknown; userName?: unknown }
export interface ObservationLookupFailure { ok: false; error: string }

import { fetchUserById, fetchUserByName, fetchOrderObservations, fetchOrdersByLinks } from "@changmen/db";
import { summarizeOrderObservations } from "../order_observation.js";
import { directObservationResult } from "./payload.js";

export async function resolveLookupUser(opts: LookupUserOptions | null | undefined): Promise<LookupQueryUser | null> {
  const userId = String(opts?.userId || "").trim();
  if (userId)
    return fetchUserById(userId);
  const userName = String(opts?.userName || "").trim();
  if (userName)
    return fetchUserByName(userName);
  return null;
}

export async function lookupObservationOnly<A>(user: LookupQueryUser, anchor: A, link: unknown = 0, selector: Readonly<Record<string, unknown>> = {}, preferDirect: unknown = false): Promise<ObservationLookupFailure | DirectObservationResult<LookupObservationQuery, A>> {
  const query = await fetchOrderObservations(user.id, link, 2000, [], selector);
  const observation = summarizeOrderObservations(query) as unknown as LookupObservationQuery & ObservationSummary;
  if (!observation.events?.length)
    return { ok: false, error: observation.status === "unavailable" ? "执行观察记录暂不可用" : "未找到订单或执行记录（可能尚未上传）" };
  // [changmen 扩展] 按事件的明确身份批量读取当前订单，不通过时间或平台相同猜测关联。
  const refs = observation.events.filter(event => event.provider && event.orderId && event.accountId !== undefined);
  const links = [...new Set(refs.map(event => event.linkId).filter(value => Number.isSafeInteger(value) && value !== 0))];
  const candidates = preferDirect && links.length ? await fetchOrdersByLinks(user.id, links) : [];
  const orders = candidates.filter(order => refs.some(event => String(order.order_id) === event.orderId
    && order.provider === event.provider && Number(order.player_id) === event.accountId && Number(order.link) === event.linkId));
  const resolvedLink = link || (new Set(observation.events.map(event => event.linkId)).size === 1 ? observation.events[0].linkId : 0);
  return directObservationResult(user, anchor, resolvedLink, query, orders, Boolean(link) || (preferDirect && links.length > 0));
}
