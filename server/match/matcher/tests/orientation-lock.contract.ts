import type { OrientationLock, OrientationRow, SideMode } from "../compose/sides/orientation_lock.ts";
import {
  findPlatformMatch, isStickyOrientationEnabled, parseLockedGb,
  pickLockFromAnchors, resolveOrientationLock, sideModeAgainstLock,
  teamIdsFromPm, titleFromLock,
} from "../compose/sides/orientation_lock.ts";

// Compile-only contracts preserve raw metadata and narrow a cleared versus held lock.
const snapshot = { SourceMatchID: "ob1", SourceGameID: "3", HomeID: "h", AwayID: "a", extra: { version: 7 } };
const found = findPlatformMatch({ OB: [snapshot] as const }, "OB", "ob1");
const metadata: number | undefined = found?.extra.version;
const missing: null | typeof snapshot = findPlatformMatch({ OB: { absent: null, one: snapshot } }, "OB", null);
const row: OrientationRow & { extra: { keep: true } } = { Matchs: { OB: "ob1" }, Title: "A vs B", extra: { keep: true } };
const lock: OrientationLock = resolveOrientationLock(row, { OB: { ob1: snapshot } }, { home_gb_team_id: 1, away_gb_team_id: "2" }, { stickyOrientation: true });
if (lock.locked) {
  const home: string = lock.homeGb;
  const source: string = lock.lockSource;
  void [home, source];
} else {
  const home: null = lock.homeGb;
  const source: null = lock.lockSource;
  void [home, source];
}
const retained: true = row.extra.keep;
const mode: SideMode = sideModeAgainstLock("OB", snapshot, "1", "2", { home: "A", away: "B" });
const title: string = titleFromLock("1", "2");
const rawFallback: string | { keep: true } = titleFromLock(null, null, { keep: true } as const);
const parsed: string | null = parseLockedGb({ untrusted: true });
const homeId: string = teamIdsFromPm("OB", snapshot).homeId;
const anchor: string | undefined = pickLockFromAnchors(row.Matchs, { OB: { ob1: snapshot } })?.anchorPlatform;
// @ts-expect-error Boolean options must not silently admit string configuration values.
isStickyOrientationEnabled({ stickyOrientation: "1" });
// @ts-expect-error Match source IDs are scalar IDs, not nested records.
findPlatformMatch({ OB: { one: { SourceMatchID: { id: 1 } } } }, "OB", "1");
// @ts-expect-error Orientation slots refer to source IDs, not whole matches.
resolveOrientationLock({ Matchs: { OB: snapshot } }, {});
// @ts-expect-error The returned decision is one of the three existing modes.
const inventedMode: SideMode = "auto";
void [metadata, missing, retained, mode, title, rawFallback, parsed, homeId, anchor, inventedMode];
