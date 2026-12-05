import type { GtcMonitorOrder } from "./gtc_order_reader.ts";

export interface GtcResultTransportInput { result?: unknown; anchors?: unknown }
export interface GtcResultAnchor { executionId: string; playerId: number; provider: string; orderId: string }
interface GtcResultRaw { pmSide?: unknown; pmGtcExecutionId?: unknown }

import * as db from "@changmen/db";
import { assertPlayerOwnedByUser } from "../../account/player_ownership.js";
import { toClientOrder } from "../../account/order/dto.js";
import { uuid, jsonField } from "./gtc_result_inputs.ts";
import { validateGtcConfirmedResult } from "./results.js";

export async function syncGtcConfirmedResult(body: GtcResultTransportInput, owner: unknown): Promise<boolean> {
  const result = validateGtcConfirmedResult(jsonField(body.result, "result"), owner);
  const owned = await assertPlayerOwnedByUser(result.playerId, owner);
  if (!owned.ok || owned.player?.provider !== "Polymarket") throw new Error(owned.msg || "GTC 结果账号归属或场馆无效");
  return db.savePmGtcConfirmedResult(owner, result);
}

export async function readGtcConfirmedResults(body: GtcResultTransportInput, owner: unknown): Promise<GtcMonitorOrder[]> {
  const anchors = jsonField(body.anchors, "anchors") as GtcResultAnchor[];
  if (!Array.isArray(anchors) || anchors.length > 1000 || anchors.some(anchor => !anchor || !uuid(anchor.executionId)
    || !Number.isSafeInteger(anchor.playerId) || anchor.playerId <= 0 || typeof anchor.provider !== "string"
    || typeof anchor.orderId !== "string" || !anchor.orderId.trim())) throw new Error("GTC 原单结果读取身份无效");
  const grouped = new Map<number, GtcResultAnchor[]>();
  for (const anchor of anchors) { const list = grouped.get(anchor.playerId) ?? []; list.push(anchor); grouped.set(anchor.playerId, list); }
  const rows: GtcMonitorOrder[] = [];
  for (const [playerId, originals] of grouped) {
    const owned = await assertPlayerOwnedByUser(playerId, owner); if (!owned.ok) throw new Error(owned.msg);
    for (const row of await db.fetchOrdersByPlayerOrderIdsStrict(playerId, owner, originals.map(anchor => anchor.orderId))) {
      if (Number(row.player_id) !== playerId || row.user_id !== owner) throw new Error("GTC 原单结果账号归属无效");
      const matching = originals.filter(anchor => anchor.provider === row.provider && anchor.orderId.toLowerCase() === String(row.order_id).toLowerCase());
      if (!matching.length || (row.raw as GtcResultRaw | null | undefined)?.pmSide === "sell") continue;
      const ids = new Set(matching.map(anchor => anchor.executionId));
      if (ids.size !== 1 || ((row.raw as GtcResultRaw | null | undefined)?.pmGtcExecutionId && !ids.has((row.raw as GtcResultRaw).pmGtcExecutionId as string))) throw new Error("GTC 原单结果身份冲突");
      rows.push({ ...toClientOrder(row), PmGtcExecutionId: [...ids][0] });
    }
  }
  return rows;
}
