import type { ClientMatchIdentityAdapter } from "@changmen/match-identity/types";
import { collectPlatformEntries } from "../compose/normalize/platform_entry.ts";
import { collapsePbEntriesByRotNum, indexEntriesWithPbAliases, pickPrimaryPbEntry, pickPrimaryPbSourceId } from "../compose/normalize/pb_rotnum_collapse.ts";
import { resolveIdsDryRun, resolveIdsForWrite } from "../compose/ids/resolve_ids.ts";

// Compile-only public contracts retain venue metadata and assigned bet fields.
const snapshot = { SourceMatchID: "live", IsLive: 1, Home: "A", Away: "B", extra: { version: 7 } };
const matches = { PB: { live: snapshot } };
const entries = collectPlatformEntries(matches);
const collapsed = collapsePbEntriesByRotNum(entries, {
  existingClientRows: [{ endedAt: null, Matchs: { PB: "live" } }] as const,
});
const metadata: number = collapsed.entries[0]!.nativeRow.extra.version;
const primaryMetadata: number | undefined = pickPrimaryPbEntry(entries)?.nativeRow.extra.version;
const indexedMetadata: number | undefined = indexEntriesWithPbAliases(entries).get("PB:live")?.nativeRow.extra.version;
const primaryId: string = pickPrimaryPbSourceId(["live", 2] as const, { PB: [snapshot] as const });

const rows = [{ Matchs: { PB: "live" }, extra: "keep", Bets: [{ Map: 0, marker: "bet metadata" }] }] as const;
const assigned = resolveIdsDryRun(rows, {
  matches,
  existingClientRows: [{ id: "1", Matchs: { PB: "live" }, ended_at: null }],
  existingIdKeyIndex: new Map([["match:id:a:b", 1]]),
});
const assignedId: number = assigned[0]!.ID;
const assignedBetId: number = assigned[0]!.Bets[0]!.MatchID;
const retained: "keep" = assigned[0]!.extra;
const retainedBet: "bet metadata" = assigned[0]!.Bets[0]!.marker;
declare const adapter: ClientMatchIdentityAdapter;
const written: Promise<typeof assigned> = resolveIdsForWrite(adapter, rows, { matches });

// @ts-expect-error Sticky IDs must be the normalized string source IDs.
pickPrimaryPbEntry(entries, { stickySourceMatchIds: new Set([7]) });
// @ts-expect-error A platform source ID cannot be an arbitrary object.
resolveIdsDryRun([{ Matchs: { PB: { id: 1 } } }]);
// @ts-expect-error Identity indexes map merge keys to numeric client IDs.
resolveIdsDryRun(rows, { existingIdKeyIndex: new Map([["match:id:a:b", "1"]]) });
// @ts-expect-error The write path requires the explicit identity adapter methods.
resolveIdsForWrite({}, rows);
void [metadata, primaryMetadata, indexedMetadata, primaryId, assignedId, assignedBetId, retained, retainedBet, written];
