import type { InvariantResult, InvariantRow, PhysicalSideResult } from "../compose/invariants.ts";
import {
  checkBetsWithinPeriods, checkHomeSlotConsistency, checkNotSamePhysicalSide,
  checkReverseSubsetOfSources, checkSourcesMatchLockTeams, checkUnlockedEmpty, resolveOidToGb,
} from "../compose/invariants.ts";

// Compile-only: all checks accept frozen snapshots without requiring writable data.
const row = {
  ID: "7", HomeGbTeamId: "h", AwayGbTeamId: "a", Matchs: { OB: "o", RAY: "r" },
  _periods: [0, "2"], Reverse: ["OB"],
  Bets: [{ Map: "0", Sources: { OB: { HomeID: "oh", AwayID: "oa" }, RAY: null } }],
} as const;
const native = { "OB:0": { HomeID: "oh", AwayID: "oa" } } as const;
const matches = { OB: { o: { SourceMatchID: "o", HomeID: "team-h", AwayID: "team-a" } } } as const;
const home: InvariantResult = checkHomeSlotConsistency(row, native);
const reverse: InvariantResult = checkReverseSubsetOfSources(row);
const unlocked: InvariantResult = checkUnlockedEmpty(row);
checkBetsWithinPeriods(undefined);
checkBetsWithinPeriods(null);
checkBetsWithinPeriods({ _periods: "invalid" });
const iterableReverse: InvariantRow = { Reverse: new Set<unknown>(["OB", 0]) };
checkReverseSubsetOfSources(iterableReverse);
const periods = checkBetsWithinPeriods(row);
if (periods.skipped) { const passed: true = periods.ok; void passed; }
const physical: PhysicalSideResult = checkNotSamePhysicalSide(row, {
  platformA: "OB", slotA: "Home", platformB: "RAY", slotB: "Away", nativeByPlatformMap: native, matches,
});
if (physical.skipped) {
  const passed: true = physical.ok;
  // @ts-expect-error A skipped result has no physical-side resolution fields.
  physical.gbA;
  void passed;
} else {
  const gb: string | null = physical.gbA;
  const violations: string[] = physical.violations;
  void [gb, violations];
}
checkNotSamePhysicalSide({});
checkSourcesMatchLockTeams(row, { nativeByPlatformMap: native, matches, map: "0" });
const resolved: string | null = resolveOidToGb("OB", 0, null, undefined);
// @ts-expect-error Bet collections must retain their array shape.
checkHomeSlotConsistency({ Bets: {} });
// @ts-expect-error Source match slots hold scalar IDs, not platform rows.
checkNotSamePhysicalSide({ Matchs: { OB: { id: "o" } } });
// @ts-expect-error Side selectors refer to the two projected sides.
checkNotSamePhysicalSide(row, { slotA: "Draw" });
// @ts-expect-error This checker reads the row before it can skip.
checkUnlockedEmpty(null);
void [home, reverse, unlocked, resolved];
