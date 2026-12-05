import type * as profitEntry from "./profit_cny.js";
import * as profit from "./profit_aggregation.ts";
import type * as bookingEntry from "./group_home.js";
import * as booking from "./profit_booking.ts";
import type * as dateEntry from "./date_key.js";
import * as date from "./date_key_value.ts";

const profitBoundary: typeof profitEntry = profit;
const profitReverse: typeof profit = profitBoundary;
const bookingBoundary: typeof bookingEntry = booking;
const bookingReverse: typeof booking = bookingBoundary;
const dateBoundary: typeof dateEntry = date;
const dateReverse: typeof date = dateBoundary;
const rows = Object.freeze([{ id: 1, user_id: "u", order_id: "x", link: 7, extra: "retained" }]);
const deduped: typeof rows[number][] = profit.dedupeOrdersByUserOrderId(rows);
const groups: typeof rows[number][][] = booking.groupRawOrdersForProfit(rows);
booking.forEachBookedProfitGroup(rows, (items, homeKey) => {
  const retained: string = items[0]!.extra;
  const key: string = homeKey;
  void [retained, key];
});
const rawMoney: number = profit.moneyForProfitAggregate({ money: "7" });
const key: string = date.toDateKey();
// @ts-expect-error Raw money has already been converted at the aggregate boundary.
const textMoney: string = profit.betMoneyForProfitAggregate({ bet_money: "7" });
// @ts-expect-error Typed collection inputs are arrays rather than scalar objects.
profit.dedupeOrdersByUserOrderId({ id: 1 });
// @ts-expect-error Callbacks remain synchronous from the booking function's perspective.
const awaited: Promise<void> = booking.forEachBookedProfitGroup(rows, async () => {});
// @ts-expect-error Calendar keys are strings.
const numericDate: number = date.toDateKey(7);
void [profitBoundary, profitReverse, bookingBoundary, bookingReverse, dateBoundary, dateReverse, deduped, groups, rawMoney, key, textMoney, awaited, numericDate];
