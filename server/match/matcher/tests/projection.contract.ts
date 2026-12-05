import type { ProjectionRow, ProjectionStats, PlatformSourceResult } from "../compose/sides/project_sources.ts";
import {
  applyOverride, betHasOdds, normalizeOverrideMode, projectClientMatchSides,
  projectList, projectPlatformSource, resolveRawSourceForMap,
} from "../compose/sides/project_sources.ts";

// Compile-only contracts: opaque raw values are coerced only by existing runtime code.
const raw = { HomeID: "token-h", AwayID: "token-a", HomeOdds: "1.9", AwayOdds: 2, metadata: { version: 7 } };
const matches = { OB: { o: { SourceMatchID: "o", BO: "3", Home: "A", Away: "B", host: "collector" } } };
const projected = projectPlatformSource({ platform: "OB", pm: matches.OB.o, raw, homeGb: "h", awayGb: "a", overrideMode: { mode: { mode: "force_reversed" } } });
if (projected.source) {
  const version: number = projected.source.metadata.version;
  const id: string = projected.source.HomeID;
  void [version, id];
} else {
  const omitted: "omit" | "ambiguous" = projected.mode;
  const reason: string = projected.omitReason;
  void [omitted, reason];
}
const hit = resolveRawSourceForMap({ platform: "OB", primarySourceMatchId: "o", mapNum: "3", matches });
const host: string | undefined = hit.pm?.host;
const sourceId: string = hit.sourceMatchId;
const odds: number | undefined = hit.raw?.HomeOdds;
const rows: ProjectionRow[] = [{ ID: "01", Matchs: { OB: "o" }, Round: "3", Bets: [{ Map: NaN, Sources: { OB: raw } }] }];
const result = projectClientMatchSides(rows[0]!, { matches, existingRow: { home_gb_team_id: "h", away_gb_team_id: "a" }, platformOverrides: { 1: { OB: { mode: "force_aligned" } } } });
if (result.locked) { const home: string = result.homeGb; void home; }
else { const noLock: null = result.lockSource; void noLock; }
const readonlyOuter: readonly ProjectionRow[] = rows;
const stats: ProjectionStats = projectList(readonlyOuter, { matches, existingClientRows: [{ id: "1", HomeGbTeamId: "h" }] });
projectList(null, {});
projectList(undefined, {});
const unknownValue: unknown = { HomeID: 0 };
if (betHasOdds(unknownValue)) { const home: unknown = unknownValue.HomeID; void home; }
const override: "force_aligned" | "force_reversed" | undefined = normalizeOverrideMode({ mode: "force_aligned" });
const mode: "aligned" | "reversed" | "ambiguous" = applyOverride("reversed", override);
const diagnostic: PlatformSourceResult<typeof raw> = projected;
// @ts-expect-error Raw source values must retain their object shape.
projectPlatformSource({ platform: "OB", raw: 42 });
// @ts-expect-error Automatic side mode must be one of the established modes.
applyOverride("force_reversed", undefined);
// @ts-expect-error Projecting writes bet sources and replaces shells; Bets is an array.
projectClientMatchSides({ Bets: {} });
// @ts-expect-error Source match slots contain scalar IDs, not platform rows.
projectClientMatchSides({ Matchs: { OB: { id: "o" } } });
// @ts-expect-error The list context is required by the existing runtime.
projectList([]);
const readonlyBets: readonly { Map: number }[] = [{ Map: 0 }];
// @ts-expect-error The row's Bets collection is writable during projection.
projectClientMatchSides({ Bets: readonlyBets });
void [host, sourceId, odds, stats, mode, diagnostic];
