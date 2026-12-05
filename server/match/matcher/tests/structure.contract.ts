import type { PeriodBets, StructureRow, StructureTimers } from "../compose/structure/resolve_structure.ts";
import {
  applyObLiveRoundGate, collectPeriods, liveRound, refreshRoundsFromTimers,
  resolveMatchStructure, resolveRowBo, resolveRowStructure,
} from "../compose/structure/resolve_structure.ts";

// Compile-only: retain caller metadata, nullable outer identity and raw coercible values.
const rows = [{ Matchs: { OB: "o", PB: 0 }, Round: "3", metadata: { host: "backend" } }];
const timers: StructureTimers = { OB: { timer: [{ MatchID: "o", roundId: "3", StartTime: "42" }] } };
const bets: PeriodBets = { "OB:o": { bets: [{ Map: "invalid" }, { Map: Infinity }] } };
const matches = { OB: { o: { BO: "3", IsLive: 2 } } };
const result: typeof rows = resolveMatchStructure(rows, { matches, timers, bets });
const host: string = result[0]!.metadata.host;
const readonlyOuter: readonly typeof rows[number][] = rows;
const sameOuter: typeof readonlyOuter = resolveMatchStructure(readonlyOuter, { matches });
const nil: null = resolveMatchStructure(null);
const absent: undefined = resolveMatchStructure(undefined);
const rawRows: StructureRow[] = [{ Round: NaN, RoundStart: false, BO: "invalid", _periods: [] }];
refreshRoundsFromTimers(rawRows, timers);
applyObLiveRoundGate(rawRows, matches, undefined);
const round: number = liveRound(timers, "OB", 0).round;
const bo: number = resolveRowBo(undefined, matches);
const periods: number[] = collectPeriods({ Matchs: { PB: "p" }, _pbSiblingSourceMatchIds: ["s", 0] }, bets, "3", matches);
const decider: number = resolveRowStructure(null).deciderMap;
// @ts-expect-error Timer buckets must expose a timer array.
liveRound({ OB: { timer: {} } }, "OB", "o");
// @ts-expect-error Source IDs are scalars, not platform rows.
resolveMatchStructure([{ Matchs: { OB: { id: "o" } } }]);
// @ts-expect-error Period bet blocks contain arrays, not keyed bet dictionaries.
collectPeriods({}, { "OB:o": { bets: { first: { Map: 1 } } } });
// @ts-expect-error Derived period collections contain numbers.
resolveMatchStructure([{ _periods: ["1"] }]);
void [host, sameOuter, nil, absent, round, bo, periods, decider];
