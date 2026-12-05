import type { GtcExecution } from "@changmen/shared/pm_gtc";
import type { OrderModeReadResult } from "../order_mode_reader.ts";
import type { GtcMonitorOrder } from "./gtc_order_reader.ts";
import { getGtcMonitorOrders, getGtcOrders } from "./gtc_order_reader.ts";
import { getGtcMonitorOrders as facade } from "./orders.js";

declare const execution: GtcExecution;
const monitor: Promise<GtcMonitorOrder[]> = getGtcMonitorOrders({ ids: "[]" }, "owner", [execution]);
const fallback: Promise<GtcMonitorOrder[]> = facade({ ids: [] }, "owner", null);
const page: Promise<OrderModeReadResult> = getGtcOrders({ pageIndex: "2" }, "owner");
// @ts-expect-error recovered records must have persisted execution facts
getGtcMonitorOrders({ ids: [] }, "owner", [{}]);
// @ts-expect-error monitor input is an object boundary, not a bare ID list
getGtcMonitorOrders("[]", "owner");
// @ts-expect-error raw projection fields do not promise a string provider
const provider: string = (await monitor)[0]!.Type;
// @ts-expect-error sparse IDs and iterator access preserve a potentially absent identity
const identity: string = (await monitor)[0]!.PmGtcExecutionId;
void [monitor, fallback, page, provider, identity];
