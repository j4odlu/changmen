import type * as monitor from "./ray_monitor_orders.js";
import * as nativeMonitor from "./ray_monitor_read_service.ts";
import type * as pf from "./admin_pf.js";
import * as nativePf from "./predictfun_membership_retired.ts";
import type { ClientOrderProjection } from "./order/dto.js";
const monitorBoundary: typeof monitor = nativeMonitor;
const monitorReverse: typeof nativeMonitor = monitorBoundary;
const pfBoundary: typeof pf = nativePf;
const pfReverse: typeof nativePf = pfBoundary;
const recovered: Promise<ClientOrderProjection[]> = nativeMonitor.listRayMonitorOrders("7", "u", Object.freeze([" original "]));
const validatedAtRuntime: Promise<ClientOrderProjection[]> = nativeMonitor.listRayMonitorOrders(7, "u", null);
const removed: Promise<never>[] = [nativePf.listAdminPredictFunMembers(), nativePf.getAdminPredictFunFeeConfig(), nativePf.saveAdminPredictFunFeeConfig(null), nativePf.ensurePredictFunHouseAccount(), nativePf.rechargeAdminPredictFunMember(), nativePf.listAdminPredictFunMoneyLogs(), nativePf.listAdminPredictFunMemberOrders()];
const message: typeof pf.PF_MEMBERSHIP_REMOVED_MSG = nativePf.PF_MEMBERSHIP_REMOVED_MSG;
// @ts-expect-error Recovery reads are asynchronous.
const immediate: ClientOrderProjection[] = nativeMonitor.listRayMonitorOrders(7, "u");
// @ts-expect-error All retired endpoints return rejected promises.
const synchronous: never = nativePf.listAdminPredictFunMembers();
// @ts-expect-error Client projections omit internal PF fee fields.
type InternalFee = ClientOrderProjection["PfFillCostUsdt"];
// @ts-expect-error Unified permission profiles retain their existing object shape.
nativePf.listAdminPredictFunMembers("admin");
void [monitorBoundary, monitorReverse, pfBoundary, pfReverse, recovered, validatedAtRuntime, removed, message, immediate, synchronous];
