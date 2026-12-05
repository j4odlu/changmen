import { recoverPmGtc } from "./gtc_recovery_reader.ts";
import type { GtcRecoveryResult, GtcRecoveryIds } from "./gtc_recovery_reader.ts";

const recovered: Promise<GtcRecoveryResult> = recoverPmGtc({ discover: "true", knownRevisions: "{}", monitorIds: "[]" }, "owner");
const sparse: GtcRecoveryIds = [undefined];
// @ts-expect-error recovery body fields are read from an object
recoverPmGtc(null, "owner");
const result = await recovered;
if (result.executions?.ok) {
  const owner: string = result.executions.rows[0]!.owner;
  void owner;
} else if (result.executions) {
  const message: unknown = result.executions.message;
  // @ts-expect-error Error.message may retain arbitrary values supplied by JS callers
  const text: string = result.executions.message;
  void [message, text];
}
for (const section of result.orders) {
  if (!section.ok) {
    // @ts-expect-error failed financial partitions do not contain rows
    section.rows;
  }
}
void [recovered, sparse];
