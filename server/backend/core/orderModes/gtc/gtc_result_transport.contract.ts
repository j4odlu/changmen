import { syncGtcConfirmedResult, readGtcConfirmedResults } from "./gtc_result_transport.ts";
import { syncGtcConfirmedResult as facade } from "./results.js";
import { uuid, jsonField } from "./gtc_result_inputs.ts";
import type { GtcMonitorOrder } from "./gtc_order_reader.ts";

const saved: Promise<boolean> = syncGtcConfirmedResult({ result: "{}" }, "owner");
const forwarded: Promise<boolean> = facade({ result: null }, "owner");
const rows: Promise<GtcMonitorOrder[]> = readGtcConfirmedResults({ anchors: "[]" }, "owner");
const decoded: unknown = jsonField("[]", "anchors");
const valid: boolean = uuid("untrusted");
// @ts-expect-error decoded form data is untrusted until its existing runtime checks
const trusted: string[] = decoded;
// @ts-expect-error transport reads object body fields
readGtcConfirmedResults([], "owner");
// @ts-expect-error sync is asynchronous
const immediate: boolean = syncGtcConfirmedResult({}, "owner");
// @ts-expect-error raw projection fields do not promise a string provider
const provider: string = (await rows)[0]!.Type;
void [saved, forwarded, rows, decoded, valid, trusted, immediate, provider];
