import { executionAnchors, partitionClientOrders } from "./order_identity.ts";
import type { ExecutionAnchor, ClientOrderWithExecutionIdentity } from "./order_identity.ts";

const record = { id: "execution", orderId: 47, plan: { playerId: "1", otherProvider: "PredictFun" }, other: {} };
const anchors: ExecutionAnchor[] = executionAnchors([record] as const);
const row = { PlayerID: 1, Type: "Polymarket", OrderID: "order", extra: 47 };
const partition = partitionClientOrders(new Set([row]), [record]);
const untouched: typeof row | undefined = partition.fok.at(0);
const tagged: ClientOrderWithExecutionIdentity<typeof row> | undefined = partition.gtc.at(0);
const extra: number | undefined = partition.gtc.at(0)?.extra;
const identity: unknown = partition.gtc.at(0)?.PmGtcExecutionId;
// @ts-expect-error records require the original plan shape
executionAnchors([{ other: {} }]);
// @ts-expect-error records require the original counterpart shape
executionAnchors([{ plan: {} }]);
// @ts-expect-error record input must support flatMap
executionAnchors(new Set([record]));
// @ts-expect-error row input remains iterable
partitionClientOrders({ PlayerID: 1 });
// @ts-expect-error partition remains synchronous
const asynchronous: Promise<unknown> = partitionClientOrders([]);
// @ts-expect-error an unknown execution ID is not narrowed to string
const requiredIdentity: string = anchors[0]!.executionId;
void [anchors, untouched, tagged, extra, identity, asynchronous, requiredIdentity];
