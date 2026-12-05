import { resolveGtcFinancialOrder } from "./rds/orderModes/gtc/pm_gtc_financial.js";
import { gtcOrderSnapshot } from "./rds/orderModes/gtc/pm_gtc_order_snapshot.js";
import { readGtcResultIdentity, type GtcIdentityQueryPort } from "./rds/orderModes/gtc/pm_gtc_result_identity.js";
import type { GtcFinancialOrder } from "@changmen/shared/pm_gtc_order";
const money: GtcFinancialOrder | undefined = resolveGtcFinancialOrder({ fills: {}, matched: "0" });
const snapshot = gtcOrderSnapshot({ plan: { otherProvider: "RAY", otherPlayerId: "historical" }, complete: false });
const version: 1 | undefined = snapshot?.version;
const client: GtcIdentityQueryPort = { query: async () => ({ rows: [] }) };
const identity: Promise<boolean> = readGtcResultIdentity(client, { provider: "PB", raw: {} });
void [money, snapshot, version, identity];
// @ts-expect-error ordinary financial fields must be numeric
resolveGtcFinancialOrder({ fills: {} }, { pmShares: "10" });
// @ts-expect-error identity result is asynchronous
const synchronous: boolean = readGtcResultIdentity(client, { raw: {} });
// @ts-expect-error raw execution identity is required
readGtcResultIdentity(client, { provider: "Polymarket" });
// @ts-expect-error the query port must return rows
readGtcResultIdentity({ query: async () => ({}) }, { raw: {} });
void synchronous;
