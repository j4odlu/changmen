import { composeOnce, resolveComposeEndPatch, shouldAllowEmptyWrite } from "@changmen/matcher/compose/compose_once.js";
import type { ComposeOnceResult } from "@changmen/matcher/compose/compose_once.js";
const pending: Promise<ComposeOnceResult> = composeOnce({ write: false, registerTeams: false, fromVenuesOnly: true });
const patch = resolveComposeEndPatch({ previousActiveIds: [7], clientRows: [{ id: "7", start_time: 100, matchs: { OB: "o" } }], platformMatches: {}, now: 200 });
const gaps: number[] = patch.activeGaps;
const ended: number[] = patch.markEndedIds;
const decision = shouldAllowEmptyWrite({ info: [], previousActiveIds: [7], processedActiveIds: new Set([7]), endedCount: 1 });
if (!decision.ok) {
  const uncovered: number | undefined = decision.uncoveredCount;
  void uncovered;
}
async function checkResult() {
  const out = await pending;
  const wrote: boolean = out.wrote;
  const count: number = out.matchCount;
  const ms: number = out.timing.matchMs;
  const registered: number | undefined = out.teamReg?.registered;
  const aligned: number | undefined = out.alignStats.alignedById;
  // @ts-expect-error A backfill result is absent in dry-run and may fail after a committed write.
  const updated: number = out.matchIdBackfill.updated;
  void [wrote, count, ms, registered, aligned, updated];
}
// @ts-expect-error Writing is a boolean option.
composeOnce({ write: "true" });
// @ts-expect-error Clock overrides are numeric milliseconds.
resolveComposeEndPatch({ now: "now" });
// @ts-expect-error Coverage uses numeric previous IDs without coercion.
shouldAllowEmptyWrite({ previousActiveIds: ["7"] });
// @ts-expect-error A returned lifecycle patch is a list of numeric IDs.
const wrong: string[] = patch.markEndedIds;
void [gaps, ended, checkResult, wrong];
