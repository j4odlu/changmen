import { readOrdersForMode } from "./order_mode_reader.ts";
import type { OrderModeReadResult } from "./order_mode_reader.ts";
import { executionAnchors } from "./identity.js";
import { fetchOrdersByExecutionPage } from "@changmen/db";

const records = [{ id: "execution", plan: { playerId: 1 }, other: {} }] as const;
const result: Promise<OrderModeReadResult> = readOrdersForMode({ date: 47, pageIndex: "2.5", pageSize: Infinity }, "owner", "GTC", records);
const page: Promise<{ rows: Record<string, unknown>[]; total: unknown }> = fetchOrdersByExecutionPage("date", "owner", "FOK", executionAnchors(records), -1, 2.5);
async function checkResult(): Promise<void> {
  const response = await result;
  const identity: unknown = response.list.at(0)?.PmGtcExecutionId;
  const player: number | undefined = response.list.at(0)?.PlayerID;
  const total: number = response.total;
  // @ts-expect-error an empty result remains possible
  const requiredPlayer: number = response.list.at(0)?.PlayerID;
  void [identity, player, total, requiredPlayer];
}
// @ts-expect-error reader stays asynchronous
const immediate: OrderModeReadResult = readOrdersForMode({}, "owner", "FOK", []);
// @ts-expect-error record input requires original structural plan and counterpart fields
readOrdersForMode({}, "owner", "GTC", [{}]);
// @ts-expect-error DB row shape is not a guaranteed formatted client order
const projected: Promise<{ rows: { PlayerID: number }[]; total: number }> = fetchOrdersByExecutionPage("date", "owner", "GTC", []);
void [page, checkResult, immediate, projected];
