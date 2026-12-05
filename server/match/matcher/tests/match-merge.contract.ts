import { matchMergeOnce, ensureTeamPlugin, invalidateTeamPlugin, resetTeamPluginCache } from "@changmen/matcher/ops/match_merge_once.js";
import type { MatchMergeOptions, MatchMergeResult } from "../ops/match_merge_once.ts";
const options: MatchMergeOptions = { afterInFlight: true };
const pending: Promise<MatchMergeResult> = matchMergeOnce(options);
const plugin: Promise<void> = ensureTeamPlugin();
const reset: void = resetTeamPluginCache();
const invalidated: void = invalidateTeamPlugin();
async function check() {
  const result = await pending;
  const writer: "composer" = result.writer;
  const count: number = result.matchCount;
  const aligned: number | undefined = result.alignStats.alignedById;
  const backfilled: number | undefined = result.matchIdBackfill?.updated;
  const hot: null = result.hotCollector;
  // @ts-expect-error The operation remains asynchronous.
  const synchronous: MatchMergeResult = pending;
  // @ts-expect-error Scheduler options are domain flags, not strings.
  matchMergeOnce({ afterInFlight: "1" });
  void [writer, count, aligned, backfilled, hot, synchronous];
}
void [plugin, reset, invalidated, check];
