/// <reference path="../../../../rds/admin_notification_contracts.d.ts" />
import type { NotificationOrderRow } from "./order_notify.js";

import { setOrdersBoundHook, setOrdersInsertedHook } from "@changmen/db";
import { enqueueNewOrdersFromRows } from "./order_notify.js";

/** 注册服务端管理员通知（RDS hook、定时任务等） */
export function setupAdminTools(): void {
  const onOrders: (rows: readonly NotificationOrderRow[] | null | undefined) => void = rows => enqueueNewOrdersFromRows(rows);
  setOrdersInsertedHook(onOrders);
  setOrdersBoundHook(onOrders);
}
