import type * as entry from "./order_store.js";
import * as native from "./order_store_service.ts";
import type { ClientOrderProjection } from "./order/dto.js";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const previous: entry.OrderStoreRow = { order_id: "order", money: "7", raw: { retained: true } };
const merged = native.mergeOrderLogicalSave(previous, {}, { provider: "OB", money: "7" });
const money: number = merged.money;
const saved: Promise<boolean> = native.saveOrder("7", [], "u", "OB");
const bound: Promise<boolean> = native.saveOrderBind([], "u");
const rebind: Promise<entry.OrderRebindResult> = native.rebindOrderLink("u", "order", "7");
const rank: Promise<entry.UserProfitRankRow[]> = native.listUserProfitRank("2026-10-20", { includeExcluded: true });
const display: Promise<readonly entry.ClientOrderWithPlayer[]> = native.attachPlayerDisplayToClientOrders(Object.freeze([] as ClientOrderProjection[]));
const bind: entry.ParsedOrderBindRow = native.parseOrderBindRow(null);
// @ts-expect-error Raw output fields have not all been normalized by the merge policies.
const rawMoney: number = merged.raw.money;
// @ts-expect-error Persistence is asynchronous.
const immediate: boolean = native.saveOrder(7, [], "u");
// @ts-expect-error Native logical merge reads the raw snapshot directly.
native.mergeOrderLogicalSave(previous, null, {});
// @ts-expect-error No null options guard is added to leaderboard aggregation.
native.listUserProfitRank("2026-10-20", null);
void [boundary, reverse, money, saved, bound, rebind, rank, display, bind, rawMoney, immediate];
