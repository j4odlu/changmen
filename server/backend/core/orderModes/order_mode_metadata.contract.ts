import { verifyOrderExecution, preserveOrderMode } from "./order_mode_metadata.ts";
import type { OrderModeMetadata, StoredOrderModeMetadata } from "./order_mode_metadata.ts";

const incoming = { pmBuyOrderId: "buy", pmGtcExecutionId: "untrusted" };
const verified: void = verifyOrderExecution(incoming, 47);
const raw: OrderModeMetadata = {};
const previous: OrderModeMetadata = { pmGtcExecutionId: "existing", pmGtcBuyCost: 0 };
const existing: ReadonlyMap<unknown, StoredOrderModeMetadata> = new Map([[47, { order_id: "buy", raw: { pmGtcExecutionId: "parent" } }]]);
const preserved: void = preserveOrderMode(raw, previous, incoming, existing);
const unknownIdentity: unknown = raw.pmGtcExecutionId;
// @ts-expect-error metadata validation mutates the object and returns void
const result: boolean = verifyOrderExecution(incoming, "execution");
// @ts-expect-error primitive targets cannot receive the verification symbol
verifyOrderExecution("order", "execution");
// @ts-expect-error persistence remains synchronous
const asynchronous: Promise<unknown> = preserveOrderMode({}, {}, {}, new Map());
// @ts-expect-error unknown metadata is not statically normalized to a numeric cost
const cost: number = raw.pmGtcBuyCost;
void [verified, preserved, unknownIdentity, result, asynchronous, cost];
