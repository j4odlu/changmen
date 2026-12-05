import assert from "node:assert/strict";
import { afterEach, describe, it, vi } from "vitest";
vi.mock("@changmen/db", () => ({ DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000 }));
import {
  liveRound, refreshRoundsFromTimers, applyObLiveRoundGate,
  resolveRowBo, collectPeriods, resolveRowStructure, resolveMatchStructure,
} from "../compose/structure/resolve_structure.ts";

afterEach(() => vi.unstubAllEnvs());

describe("structure behavior preserved during TS migration", () => {
  it("uses nullish ID/round/start aliases and the first matching timer", () => {
    const timers = { OB: { timer: [
      { matchId: "", SourceMatchID: "m", round: 9 },
      { SourceMatchID: "m", round: 0, Round: 7, startTime: "", StartTime: 99 },
      { MatchID: "m", Map: 3, RoundStart: 12 },
    ] } };
    assert.deepEqual(liveRound(timers, "OB", "m"), { round: 0, roundStart: 0 });
    assert.deepEqual(liveRound({ OB: { timer: [{ MatchID: 0, roundId: "3", RoundStart: "12" }] } }, "OB", 0), { round: 3, roundStart: 12 });
    assert.deepEqual(liveRound({}, "OB", "m"), { round: 0, roundStart: 0 });
  });

  it("retains priority, lower-source fallback and an existing start when the chosen start is nonpositive", () => {
    const row = { Matchs: { TF: "t", OB: "o", Polymarket: "p", RAY: "r" }, Round: 8, RoundStart: 123 };
    const timers = { Polymarket: { timer: [{ matchId: "p", round: 0 }] }, OB: { timer: [{ matchId: "o", round: 2, startTime: -1 }] }, RAY: { timer: [{ matchId: "r", round: 4, startTime: 456 }] } };
    assert.equal(refreshRoundsFromTimers([row], timers), undefined);
    assert.deepEqual([row.Round, row.RoundStart], [2, 123]);
    refreshRoundsFromTimers([row], {});
    assert.deepEqual([row.Round, row.RoundStart], [2, 123]);
  });

  it("keeps insertion order for unknown providers with equal priority", () => {
    const row = { Matchs: { second: "s", first: "f" } };
    refreshRoundsFromTimers([row], { first: { timer: [{ matchId: "f", round: 1 }] }, second: { timer: [{ matchId: "s", round: 2 }] } });
    assert.equal(row.Round, 2);
    assert.equal(Object.hasOwn(row, "RoundStart"), false);
  });

  it("distinguishes no OB bucket, missing direct row, absent timers and empty timers", () => {
    const make = () => ({ Matchs: { OB: "o" }, Round: 3, RoundStart: 123 });
    const noBucket = make(), missingRow = make(), noTimer = make(), emptyTimer = make();
    applyObLiveRoundGate([noBucket], {}, { OB: { timer: [] } });
    applyObLiveRoundGate([missingRow], { OB: { other: { SourceMatchID: "o", IsLive: 2 } } }, undefined);
    applyObLiveRoundGate([noTimer], { OB: { o: {} } }, {});
    applyObLiveRoundGate([emptyTimer], { OB: { o: { IsLive: 2 } } }, { OB: { timer: [] } });
    assert.deepEqual([noBucket.Round, missingRow.Round, noTimer.Round, emptyTimer.Round], [3, 0, 3, 0]);
    assert.equal(missingRow.RoundStart, 0);
  });

  it("preserves live alias precedence, numeric zero IDs and the no-round early exit", () => {
    const emptyAlias = { Matchs: { OB: 0 }, Round: 2 };
    applyObLiveRoundGate([emptyAlias], { OB: { 0: { IsLive: "", is_live: 0 } } }, { OB: { timer: [{ MatchID: 0 }] } });
    assert.equal(emptyAlias.Round, 2);
    const invalidLive = { Matchs: { OB: 0 }, Round: 2 };
    applyObLiveRoundGate([invalidLive], { OB: { 0: { IsLive: "invalid", is_live: 2 } } }, undefined);
    assert.deepEqual([invalidLive.Round, invalidLive.RoundStart], [0, 0]);
    const untouched = { Matchs: { OB: "o" }, Round: "invalid" };
    applyObLiveRoundGate([untouched], { OB: {} }, {});
    assert.equal(untouched.Round, "invalid");
    assert.equal(Object.hasOwn(untouched, "RoundStart"), false);
  });

  it("trusts only OB BO, using fallback lookup and the original numeric coercion", () => {
    const row = { Matchs: { OB: "o", PB: "p" }, BO: 7 };
    assert.equal(resolveRowBo(row, { OB: { renamed: { SourceMatchID: "o", BO: "-3" } }, PB: { p: { BO: 5 } } }), -3);
    assert.equal(resolveRowBo(row, { OB: [{ SourceMatchID: "o", BO: Infinity }] }), Infinity);
    assert.equal(resolveRowBo({ Matchs: { PB: "p" } }, { PB: { p: { BO: 5 } } }), 0);
  });

  it("retains zero, raw map coercion, sorting and positive decider insertion", () => {
    const bets = { "OB:o": { bets: [{ Map: 3 }, { Map: "-1" }, { Map: "invalid" }, { Map: Infinity }, { Map: 3 }] }, "RAY:r": [{ Map: "2" }] };
    assert.deepEqual(collectPeriods({ Matchs: { OB: "o", RAY: "r" } }, bets, 1.5), [-1, 0, 1.5, 2, 3, Infinity]);
    assert.deepEqual(collectPeriods(null, null, -1), [0]);
  });

  it("respects the exact PB collapse switch and declared sibling maps", () => {
    const row = { Matchs: { PB: "p" }, _pbSiblingSourceMatchIds: ["s", "s", " "] };
    const bets = { "PB:p": [{ Map: 1 }], "PB:s": { bets: [{ Map: 3 }] } };
    vi.stubEnv("COMPOSER_PB_ROTNUM_COLLAPSE", " 0 ");
    assert.deepEqual(collectPeriods(row, bets), [0, 1]);
    vi.stubEnv("COMPOSER_PB_ROTNUM_COLLAPSE", "false");
    assert.deepEqual(collectPeriods(row, bets), [0, 1, 3]);
  });

  it("requires a positive round equal to the OB BO for the decider", () => {
    const row = { Matchs: { OB: "o" }, Round: "3" };
    const options = { matches: { OB: { o: { BO: "3" } } } };
    assert.deepEqual(resolveRowStructure(row, options), { bo: 3, deciderMap: 3, periods: [0, 3] });
    assert.deepEqual(resolveRowStructure({ ...row, Round: 2 }, options), { bo: 3, deciderMap: 0, periods: [0] });
  });

  it("refreshes, gates, then derives structure in place without replacing rows or metadata", () => {
    const metadata = {}, row = { Matchs: { OB: "o" }, Round: 1, BO: 9, metadata }, rows = [row];
    const options = { matches: { OB: { o: { BO: 3, IsLive: 0 } } }, timers: { OB: { timer: [{ matchId: "o", round: 3, startTime: 42 }] } } };
    assert.equal(resolveMatchStructure(rows, options), rows);
    assert.equal(rows[0], row); assert.equal(row.metadata, metadata);
    assert.deepEqual([row.Round, row.RoundStart, row.BO, row._deciderMap, row._periods], [0, 0, 3, 0, [0]]);
    assert.equal(resolveMatchStructure(null), null);
    assert.equal(resolveMatchStructure(undefined), undefined);
  });

  it("retains partial writes and exceptions on malformed rows", () => {
    const first = { Matchs: { OB: "o" } };
    assert.throws(() => refreshRoundsFromTimers([first, null], { OB: { timer: [{ matchId: "o", round: 3 }] } }), TypeError);
    assert.equal(first.Round, 3);
    assert.throws(() => liveRound({ OB: { timer: [null] } }, "OB", "o"), TypeError);
    assert.throws(() => collectPeriods({ Matchs: { OB: "o" } }, { "OB:o": [null] }), TypeError);
    assert.throws(() => resolveMatchStructure([Object.freeze({})]), TypeError);
  });
});
