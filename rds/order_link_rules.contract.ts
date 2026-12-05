import {
  isArbBindLink, isConfirmedClientBindLink, isSameOrderMatchMap,
  orderBelongsToMsRange, orderLinkSortKey, shouldAllowOrderBind,
  sqlOrderBelongsToRange, type OrderLinkRow, type OrderLinkRangeOptions,
} from "./order_link_filter.js";

const raw: unknown = { valueOf: () => 1_792_680_000_123 };
const row: OrderLinkRow = { link: raw, create_at: "1792680000123", Match: "A vs B", Bet: "[全场]" };
const options: OrderLinkRangeOptions = { alias: "orders." };
const key: number = orderLinkSortKey(raw);
const bind: boolean = shouldAllowOrderBind(row, raw);
const confirmed: boolean = isConfirmedClientBindLink(raw);
const same: boolean = isSameOrderMatchMap(null, row);
const belongs: boolean = orderBelongsToMsRange(raw, raw, 1, 2);
const sql: string = sqlOrderBelongsToRange("1", 2, options);
void [key, bind, confirmed, same, belongs, sql, isArbBindLink(null)];

// @ts-expect-error normalized sort keys are numeric
const badKey: string = orderLinkSortKey(raw);
// @ts-expect-error binding guard results are boolean
const badBind: number = shouldAllowOrderBind(row, raw);
// @ts-expect-error row input must expose order fields
isSameOrderMatchMap(123, row);
// @ts-expect-error the options object itself cannot be null
sqlOrderBelongsToRange(1, 2, null);
// @ts-expect-error date range bounds are normalized milliseconds
orderBelongsToMsRange(raw, raw, "1", 2);
void [badKey, badBind];
