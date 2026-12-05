import { upsertPmGtcOrders, _rdsUpsertOrders } from "./rds/orderModes/gtc/pm_gtc_orders_store.js";
import { savePmGtcConfirmedResult } from "./rds/orderModes/gtc/pm_gtc_results.js";
import type { GtcConfirmedResult } from "@changmen/shared/pm_gtc_result";
const batch: Promise<boolean> = upsertPmGtcOrders([{ provider: "Polymarket", raw: { pmGtcBuyCost: 0 } }]);
declare const confirmed: GtcConfirmedResult;
const result: Promise<boolean> = savePmGtcConfirmedResult("owner", confirmed);
void [batch, result];
// @ts-expect-error snapshots are a row collection
upsertPmGtcOrders({});
// @ts-expect-error confirmed result needs validated execution and financial fields
savePmGtcConfirmedResult("owner", {});
// @ts-expect-error internal transaction writer requires a connection provider
_rdsUpsertOrders({}, []);
