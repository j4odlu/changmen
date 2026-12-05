import type * as entry from "./link.js";
import * as native from "./order_link_policy.ts";

const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const rows = Object.freeze([{ order_id: "order", user_id: "u", provider: "OB", link: "7", extra: "retained" }]);
const aligned: entry.OrderLinkRow[] = native.alignRawPredictionSellLinksToBuys(rows);
const merged: Promise<entry.OrderLinkRow[]> = native.mergePredictionBuySellSiblings(rows, { userId: "u" });
const booked: Promise<entry.OrderLinkRow[]> = native.enrichOrdersBelongingToDate(rows, "2026-10-20");
const found = native.findOrderRowById(new Map([["order", { marker: "retained" }]]), "ORDER");
const marker: string | undefined = found?.marker;
const link: number = native.resolveSaveOrderLink({}, {}, "order", 1000, new Map(), new Map([["order", { link: "7" }]]), new Map(), "OB");
native.mergePredictionBuySellSiblings(null);
// @ts-expect-error Link alignment retains raw field values until each existing conversion runs.
const rawLink: number = aligned[0]!.link;
// @ts-expect-error Sibling enrichment is asynchronous.
const immediate: entry.OrderLinkRow[] = native.mergePredictionBuySellSiblings(rows);
// @ts-expect-error A missing map entry is still possible.
const alwaysFound: { marker: string } = native.findOrderRowById(new Map<string, { marker: string }>(), "order");
// @ts-expect-error Save link resolution returns a numeric Link.
const textLink: string = native.resolveSaveOrderLink({}, {}, "order", 1000, new Map(), new Map(), new Map(), "OB");
// @ts-expect-error Options are read directly, with no null guard.
native.mergePredictionBuySellSiblings(rows, null);
void [boundary, reverse, aligned, merged, booked, marker, link, rawLink, immediate, alwaysFound, textLink];
