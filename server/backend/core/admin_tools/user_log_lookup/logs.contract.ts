import type * as entry from "./logs.js";
import * as native from "./log_projection.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const parsed: unknown = native.parseLogData('{"raw":true}');
const summary: entry.UserLogSummary = native.summarizeUserLog({ title: "请求盘口数据", data: { options: { itemId: { raw: true } } } });
const source = Object.freeze([{ id: "one", kind: "check", createAt: "10", extraId: 7 }]);
const segments = native.buildLogSegments(source);
const retained: number = segments[0].logs[0].extraId;
const kind: entry.UserLogKind = native.classifyLogTitle("补单取消");
const provider: string | null = native.extractLogProvider(null, parsed, kind);
// @ts-expect-error Parsed JSON and raw object values are not validated into a DTO.
const normalized: { raw: boolean } = parsed;
// @ts-expect-error Raw diagnostic identifiers retain their original representation.
const item: string = summary.itemId;
// @ts-expect-error A zero/missing diagnostic amount remains null.
const amount: number = summary.betMoney;
// @ts-expect-error Segment lists require array containers.
native.buildLogSegments({ kind: "check" });
// @ts-expect-error Raw segment metadata can be an object.
const label: string | null = segments[0].accountLabel;
void [boundary, reverse, parsed, summary, segments, retained, kind, provider, normalized, item, amount, label];
