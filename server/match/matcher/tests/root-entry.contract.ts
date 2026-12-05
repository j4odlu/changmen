import { clientMatchWriteRow, filterMultiPlatform, resolveMatchStructure, composeOnce, startMatcherLoop, LOCK_ANCHOR_PLATFORMS } from "@changmen/matcher";
import type { ComposeOnceOptions, ComposeOnceResult } from "../types/compose-once.ts";
import type { StartMatcherLoopOptions } from "../types/matcher-loop.ts";

const stamp = { revision: 7 };
const payload = clientMatchWriteRow({ ID: "7", HomeGbTeamId: "11" }, stamp);
const sameStamp: typeof stamp = payload.built_at;
const rawCanonicalId: unknown = payload.home_gb_team_id;
const rows = [{ Matchs: { OB: "o", Polymarket: "p" }, metadata: { tag: "retained" } }];
const selected = filterMultiPlatform(rows);
const tag: string = selected[0]!.metadata.tag;
const structured = resolveMatchStructure(rows);
const retainedTag: string = structured[0]!.metadata.tag;
const anchors: readonly string[] = LOCK_ANCHOR_PLATFORMS;
function consumer(options: ComposeOnceOptions, loop: StartMatcherLoopOptions) {
  const pending: Promise<ComposeOnceResult> = composeOnce(options);
  const running = startMatcherLoop(loop);
  return { pending, running };
}
// @ts-expect-error Public compose options reject text in the write boolean field.
composeOnce({ write: "yes" });
// @ts-expect-error Raw canonical IDs need validation before number-only use.
const canonicalId: number = payload.home_gb_team_id;
void [sameStamp, rawCanonicalId, tag, retainedTag, anchors, consumer, canonicalId];
