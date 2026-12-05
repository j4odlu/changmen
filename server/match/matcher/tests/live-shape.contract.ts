import type { LiveShapeBet, LiveShapeRow } from "../compose/shape/live_shape.ts";
import {
  applyLiveShape, filterMultiPlatform, preserveInitialOddsFromSources,
  refreshBetNames, sortBets, stripOrphanPlatforms, trimMapZeroLive,
} from "../compose/shape/live_shape.ts";

// Compile-only contracts retain host metadata and the outer collection identity.
const bet = { Map: "0", Sources: { OB: { HomeOdds: "1.9", AwayOdds: 2, token: "keep" } }, extra: { version: 7 } };
const rows = [{ ID: "17", Round: "1", Matchs: { OB: "ob1" }, Title: "A vs B", Bets: [bet], extra: { host: "web" } }];
const matches = { OB: { ob1: { SourceMatchID: "ob1" } } };
const result: typeof rows = applyLiveShape(rows, { matches });
const metadata: number = result[0]!.Bets[0]!.extra.version;
const host: string = result[0]!.extra.host;
const nil: null = applyLiveShape(null);
const absent: undefined = applyLiveShape(undefined);
const readonlyOuter: readonly typeof rows[number][] = rows;
applyLiveShape(readonlyOuter);
const filtered = filterMultiPlatform([rows[0]!, null, undefined] as const, "2");
const filteredHost: string = filtered[0]!.extra.host;
const raw: LiveShapeBet = { Map: "invalid", InitialHomeOdds: NaN, Sources: { OB: null, RAY: { HomeOdds: Infinity } } };
const rawRows: LiveShapeRow[] = [{ ID: "invalid", Round: null, Bets: [raw], Reverse: ["OB", 0] }];
preserveInitialOddsFromSources(raw);
preserveInitialOddsFromSources(undefined);
trimMapZeroLive(rawRows);
stripOrphanPlatforms(rawRows, undefined);
refreshBetNames(rawRows);
sortBets(rawRows);
// @ts-expect-error Bets must retain their array shape.
trimMapZeroLive([{ Bets: {} }]);
// @ts-expect-error Source slots contain scalar source IDs, not match objects.
applyLiveShape([{ Matchs: { OB: { id: 1 } } }]);
const readonlyBets: readonly LiveShapeBet[] = [{ Map: 0 }];
// @ts-expect-error Sorting mutates the bet array; readonly bet arrays are not writable inputs.
sortBets([{ Bets: readonlyBets }]);
void [metadata, host, nil, absent, filteredHost];
