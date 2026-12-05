import type * as rulesEntry from "./rules.js";
import type * as sectionsEntry from "./sections.js";
import * as rules from "./log_correlation_rules.ts";
import * as sections from "./log_section_projection.ts";
const rulesBoundary: typeof rulesEntry = rules;
const rulesReverse: typeof rules = rulesBoundary;
const sectionsBoundary: typeof sectionsEntry = sections;
const sectionsReverse: typeof sections = sectionsBoundary;
const order = { orderId: "o1", createAt: "10", create_at: "10", provider: "OB", link: -1, orderMarker: 42 };
const log = { id: 1, createAt: "10", provider: "OB", kind: "bet", logMarker: "raw", linkId: -1 };
const orders = Object.freeze([order]), logs = Object.freeze([log]);
const window: { fromMs: number; toMs: number } | null = rules.computeLogWindow(orders);
const filtered = rules.filterRelevantLogs(orders, logs);
const rawLog: string | undefined = filtered.relevant[0]?.logMarker;
const matched: unknown = filtered.relevant[0]?.matchedOrderId;
const optionalScore: number | undefined = filtered.unrelated[0]?.relationScore;
const platforms = sections.buildPlatformSections(orders, logs);
const rawOrder: number | undefined = platforms[0]?.orders[0]?.orderMarker;
const orderSection = sections.buildOrderSections(orders, logs);
const marker: number | undefined = orderSection[0]?.order?.orderMarker;
const legs = sections.buildLegSections(orders, logs, { groupLabel: "套利" });
const side: "Home" | "Away" = legs[0].side;
const attemptSide: "Home" | "Away" = legs[0].attempts[0].side;
const segmentLog: string | undefined = legs[0]?.attempts[0]?.logSegments[0]?.logs[0]?.logMarker;
// @ts-expect-error Window calculation retains a null result for no valid timestamps.
const alwaysWindow: { fromMs: number; toMs: number } = rules.computeLogWindow([]);
// @ts-expect-error Raw matched identifiers can retain numeric or absent database values.
const alwaysString: string = filtered.relevant[0].matchedOrderId;
// @ts-expect-error Section batches must be arrays.
sections.buildOrderSections(order, logs);
// @ts-expect-error Orphan attempts can have no persisted order.
const alwaysOrder: typeof order = legs[0].attempts[0].order;
void [rulesBoundary, rulesReverse, sectionsBoundary, sectionsReverse, window, rawLog, matched, optionalScore, rawOrder, marker, side, attemptSide, segmentLog, alwaysWindow, alwaysString, alwaysOrder];
