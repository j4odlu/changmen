import type * as entry from "./position_events.js";
import * as native from "./position_sell_events.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const event: entry.PositionSellEvent | null = native.normalizePositionSellEvent({ id: "sell", shares: "2", proceeds: "1" });
const events: entry.PositionSellEvent[] = native.readPositionSellEvents(Object.freeze({ sells: Object.freeze([{ id: "sell" }]) }));
const collected: entry.PositionSellEvent[] = native.collectIncomingPositionSellEvents(null, {});
const upserted: entry.PositionSellEvent[] = native.upsertPositionSellEvents(new Set([{ id: "sell" }]), Object.freeze([{ id: "SELL" }]));
const target = { extra: "retained", positionEvents: undefined as unknown };
const retained: typeof target = native.applyPositionEventsOnSave(target, {}, {}, { isSellRow: false });
const primitive: null = native.applyPositionEventsOnSave(null, {}, {});
const rowEvent: entry.PositionSellRowEvent | null = native.sellDbRowToPositionEvent({ order_id: "sell", raw: { pmSide: "sell" } });
if (event) {
  const amount: number = event.proceeds;
  // @ts-expect-error Optional price is absent for invalid/nonpositive raw values.
  const alwaysPrice: number = event.price;
  // @ts-expect-error Event origins retain the normalized literal union.
  const origin: "house" = event.origin;
  void [amount, alwaysPrice, origin];
}
// @ts-expect-error Invalid events still return null.
const alwaysEvent: entry.PositionSellEvent = native.normalizePositionSellEvent(null);
// @ts-expect-error Save options use the existing boolean flag.
native.applyPositionEventsOnSave(target, {}, {}, { isSellRow: "true" });
// @ts-expect-error Upsert inputs must support iteration.
native.upsertPositionSellEvents({ id: "scalar" }, []);
// @ts-expect-error Normalized event amounts are numeric.
const textAmount: string = events[0]!.shares;
void [boundary, reverse, event, events, collected, upserted, retained, primitive, rowEvent, alwaysEvent, textAmount];
