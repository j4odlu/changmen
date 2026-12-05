import { classifyClientMatchMergeMode, enrichClientMatchesMergeMode, getTeamPlugin, resetMatcherUiTeamPlugin } from "../ui/merge_mode.ts";
import type { TeamPlugin } from "@changmen/match-identity";
import type { ClientMatchMergeMode, MergeModePlatformRows, MergeModeTeamMaps } from "../types/merge-mode.ts";
const rows: MergeModePlatformRows = Object.freeze({ OB: Object.freeze([{ platform: "OB", source_match_id: "o", home_id: "h", away_id: "a", game: { code: "cs2" } }]) });
const maps: MergeModeTeamMaps = Object.freeze({ "OB:h": { gb_team_id: "1" }, "OB:a": { gb_team_id: "2" } });
const classified: ClientMatchMergeMode = classifyClientMatchMergeMode({ matchs: { OB: "o" } }, rows, maps);
const plugin: Promise<TeamPlugin | null> = getTeamPlugin();
const reset: void = resetMatcherUiTeamPlugin();
async function checkMetadata() {
  const output = await enrichClientMatchesMergeMode(Object.freeze([{ id: 7, matchs: { OB: "o" }, merge_mode: "old", metadata: { keep: true } }]), rows, maps);
  const id: number = output[0].id;
  const metadata: boolean = output[0].metadata.keep;
  const mode: ClientMatchMergeMode = output[0].merge_mode;
  // @ts-expect-error Enrichment replaces the old merge_mode field.
  const oldMode: string = output[0].merge_mode;
  void [id, metadata, mode, oldMode];
}
enrichClientMatchesMergeMode(null, rows);
// @ts-expect-error Platform rows remain arrays grouped by platform.
classifyClientMatchMergeMode({}, { OB: { platform: "OB" } }, maps);
// @ts-expect-error Team map values are mapping records.
classifyClientMatchMergeMode({}, rows, { "OB:h": "1" });
// @ts-expect-error Enrichment accepts a client match array.
enrichClientMatchesMergeMode({}, rows, maps);
// @ts-expect-error Cache reset does not replace or validate a plugin.
resetMatcherUiTeamPlugin({});
void [classified, plugin, reset, checkMetadata];
