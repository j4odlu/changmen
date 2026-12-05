import { mapChangmenOrder } from "./builder_order_projection.ts";
import type { BuilderDashboardOrder, BuilderDashboardOrderRow, BuilderOrderSellEvent } from "./builder_order_projection.ts";

const wire: BuilderDashboardOrderRow = { order_id: 47, user_name: { opaque: true }, raw: "opaque payload", match: { Title: "title" } };
const order: BuilderDashboardOrder = mapChangmenOrder(wire);
const price: number = order.price;
const title: string = order.matchTitle;
const identity: unknown = order.orderId;
const name: unknown = order.userName;
const events: { sells: BuilderOrderSellEvent[] } | undefined = order.positionEvents;
mapChangmenOrder({} as Record<string, unknown>);
if (events) {
  const id: string = events.sells[0]!.id;
  const maybeShares: number | undefined = events.sells[0]!.shares;
  // @ts-expect-error event numeric fields remain optional
  const requiredShares: number = events.sells[0]!.shares;
  void [id, maybeShares, requiredShares];
}
// @ts-expect-error order projection is synchronous
const pending: Promise<BuilderDashboardOrder> = mapChangmenOrder({});
// @ts-expect-error raw identity is not newly stringified
const stringId: string = order.orderId;
// @ts-expect-error raw names are not newly stringified
const stringName: string = order.userName;
// @ts-expect-error normalized amounts remain numbers
const textAmount: string = order.betMoney;
// @ts-expect-error absent position events remain undefined
const requiredEvents: { sells: BuilderOrderSellEvent[] } = order.positionEvents;
// @ts-expect-error null rows are not silently defaulted
mapChangmenOrder(null);
void [price, title, identity, name, events, pending, stringId, stringName, textAmount, requiredEvents];
