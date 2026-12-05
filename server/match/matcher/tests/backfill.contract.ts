import type { BackfillClientMatchRow, BackfillSourceId, BackfillSummary } from "../ops/backfill_platform_match_ids.ts";
import { sourceIdsToBackfill, backfillPlatformMatchIdsForIdMerges } from "../ops/backfill_platform_match_ids.ts";
import type { PlatformMatchBindingWriteResult } from "@changmen/db";

const row: BackfillClientMatchRow = { ID: "7", Matchs: { PB: "p", OB: 0, IA: null } } as const;
const ids: BackfillSourceId[] = sourceIdsToBackfill(row, { PB: [{ SourceMatchID: "p", RotNum: "42" }] });
const result: Promise<BackfillSummary> = backfillPlatformMatchIdsForIdMerges(Object.freeze([row]), null);
backfillPlatformMatchIdsForIdMerges(null);
backfillPlatformMatchIdsForIdMerges(undefined);
sourceIdsToBackfill({}, undefined);
const dbResult: PlatformMatchBindingWriteResult = { updated: true, skipped: false, conflict: false };
// @ts-expect-error Platform bindings contain scalar source IDs, not whole platform rows.
sourceIdsToBackfill({ Matchs: { PB: { SourceMatchID: "p" } } }, {});
// @ts-expect-error Client row traversal requires row objects.
backfillPlatformMatchIdsForIdMerges([null]);
// @ts-expect-error Platform snapshots contain row buckets, not scalar IDs.
backfillPlatformMatchIdsForIdMerges([row], { PB: "p" });
// @ts-expect-error Counters are numeric, not flags.
const wrong: BackfillSummary = { updated: true, skipped: 0, conflicts: 0 };
void [ids, result, dbResult, wrong];
