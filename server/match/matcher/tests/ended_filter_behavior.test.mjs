import assert from "node:assert/strict";
import { afterEach, describe, it, vi } from "vitest";
vi.mock("@changmen/db", () => ({ DEFAULT_CLIENT_MATCH_ARCHIVE_INTERVAL_MS: 3600000 }));
import {
  ALL_SOURCES_GONE_MS, allMapBetsClosed, allPlatformSourcesGone, pmSportMatchesLink,
  isClientMatchPmEnded, buildEndedSourceTombstones, buildEndedPmSportByPolymarketLink,
  isClientMatchEnded, buildPmSportByClientId, filterActiveClientMatches, buildEndedAtByClientId,
} from "../compose/shape/ended_filter.ts";

const now = 1_800_000_000_000;
const present = { OB: { o: { SourceMatchID: "o" } }, Polymarket: { p: { SourceMatchID: "p" } } };
const closed = [{ Map: 1, Sources: { OB: { Status: "Locked" } } }];
afterEach(() => vi.useRealTimers());

describe("ended filter behavior preserved during TS migration", () => {
  it("uses the exact three-minute gone boundary before live, timer and PM checks", () => {
    assert.equal(ALL_SOURCES_GONE_MS, 180000);
    const row = { StartTime: now - ALL_SOURCES_GONE_MS, Round: 2, Matchs: { Polymarket: "p", OB: "o" } };
    const timers = { OB: { timer: [{ matchId: "o", round: 2 }] } };
    assert.equal(isClientMatchEnded(row, {}, timers, now, { slug: "p", status: "running" }), true);
    assert.equal(isClientMatchEnded({ ...row, StartTime: row.StartTime + 1 }, {}, timers, now, { slug: "p", status: "running" }), false);
    assert.equal(isClientMatchEnded({ ...row, StartTime: 0 }, {}, timers, now), false);
    assert.equal(allPlatformSourcesGone({ OB: "o" }, { OB: { renamed: { SourceMatchID: "o" } } }), false);
  });

  it("requires matching PM identity, strict ended/status semantics and a started timestamp", () => {
    const row = { StartTime: now, Round: 2, Matchs: { Polymarket: "p", OB: "o" } };
    assert.equal(isClientMatchEnded(row, present, {}, now, { event_id: "p", status: "FINAL" }), true);
    for (const pm of [{ slug: "other", ended: true }, { slug: "p", ended: "true" }, { slug: "p", status: " finished " }]) assert.equal(isClientMatchEnded(row, present, {}, now, pm), false);
    assert.equal(isClientMatchEnded({ ...row, StartTime: now + 1 }, present, {}, now, { slug: "p", ended: true }), false);
    assert.equal(pmSportMatchesLink(" p ", { slug: "other", eventId: " p " }), true);
    assert.equal(pmSportMatchesLink(0, { id: 0 }), true);
  });

  it("retains nullish alias precedence and the different stored-row helper behavior", () => {
    const pm = { slug: "p", ended: true };
    assert.equal(isClientMatchPmEnded({ matchs: { Polymarket: "p" }, start_time: now / 1000, pm_sport: pm }, undefined, now), true);
    assert.equal(isClientMatchPmEnded({ Matchs: {}, matchs: { Polymarket: "p" }, StartTime: now, pm_sport: pm }, undefined, now), false);
    assert.equal(isClientMatchPmEnded({ Matchs: { Polymarket: "p" }, StartTime: "", start_time: now, pm_sport: pm }, undefined, now), false);
    assert.equal(isClientMatchEnded({ matchs: { Polymarket: "p" }, start_time: now, pm_sport: pm }, present, {}, now, pm), false);
  });

  it("keeps no-PM rows live when Round, timer or a future start applies", () => {
    const row = { StartTime: now, Matchs: { OB: "o" }, Bets: closed };
    assert.equal(isClientMatchEnded({ ...row, Round: "1" }, present, {}, now), false);
    assert.equal(isClientMatchEnded(row, present, { OB: { timer: [{ MatchID: "o", Round: 1 }] } }, now), false);
    assert.equal(isClientMatchEnded({ ...row, StartTime: now + 1 }, present, {}, now), false);
    assert.equal(isClientMatchEnded(row, present, {}, now), true);
  });

  it("retains exact status matching, first Map0 selection and required positive map sources", () => {
    assert.equal(allMapBetsClosed([{ Map: 0, Sources: { OB: { Status: "Locked" } } }]), false);
    assert.equal(allMapBetsClosed([{ Map: 0, Sources: { OB: null } }, ...closed]), false);
    assert.equal(allMapBetsClosed([{ Map: 0, Sources: { OB: { Status: "Locked" } } }, { Map: 0, Sources: { OB: { Status: "Normal" } } }, ...closed]), true);
    assert.equal(allMapBetsClosed([{ Map: 1, Sources: { OB: { Status: "normal" } } }]), true);
    assert.equal(allMapBetsClosed([...closed, { Map: 2, Sources: {} }]), false);
  });

  it("keeps the 30-minute fallback boundary and canonical IsLive priority/coercion", () => {
    const row = { StartTime: now - 30 * 60000, Matchs: { OB: "o", RAY: "r" } };
    const matches = { OB: { o: {} }, RAY: { r: { IsLive: 1 } } };
    assert.equal(isClientMatchEnded(row, matches, {}, now), false);
    assert.equal(isClientMatchEnded(row, present, {}, now), true);
    assert.equal(isClientMatchEnded({ ...row, StartTime: row.StartTime + 1 }, present, {}, now), false);
    assert.equal(isClientMatchEnded(row, { OB: { o: { IsLive: "invalid" } } }, {}, now), false);
    assert.equal(isClientMatchEnded({ ...row, Bets: closed }, { OB: { o: { IsLive: "2" } } }, {}, now), false);
  });

  it("selects the latest ended PM snapshot with last-wins ties and shallow copies", () => {
    const metadata = {}, first = { slug: " p ", ended: true, metadata, version: 1 }, second = { slug: "p", status: "final", metadata, version: 2 };
    const rows = [{ ended_at: "10", matchs: { Polymarket: " p " }, pm_sport: first }, { ended_at: 10, matchs: { Polymarket: "p" }, pm_sport: second }, { ended_at: 9, matchs: { Polymarket: "p" }, pm_sport: first }];
    const result = buildEndedPmSportByPolymarketLink(rows).get("p");
    assert.equal(result.version, 2); assert.equal(result._endedAt, 10);
    assert.notEqual(result, second); assert.equal(result.metadata, metadata);
    assert.equal(Object.hasOwn(second, "_endedAt"), false);
    assert.equal(buildEndedPmSportByPolymarketLink([{ ended_at: 0, matchs: { Polymarket: "p" }, pm_sport: first }]).get("p")._endedAt, 0);
  });

  it("preserves Map versus array ID filtering and PM object reference identity", () => {
    const pm = { slug: "p" };
    const fromMap = buildPmSportByClientId(new Map([["invalid", pm], [Infinity, pm], [1, false]]));
    assert.equal(fromMap.get(NaN), pm); assert.equal(fromMap.get(Infinity), pm); assert.equal(fromMap.has(1), false);
    const fromRows = buildPmSportByClientId([{ id: "invalid", pm_sport: pm }, { id: 0, pm_sport: pm }, { ID: "2", PmSport: pm }]);
    assert.equal(fromRows.has(NaN), false); assert.equal(fromRows.get(0), pm); assert.equal(fromRows.get(2), pm);
  });

  it("keeps raw ended values and Map-only nonfinite IDs without treating zero as active", () => {
    const values = buildEndedAtByClientId([{ id: 0, ended_at: 0 }, { id: 1, ended_at: false }, { id: 2, ended_at: "invalid" }, { id: 3, ended_at: "" }, { id: "invalid", ended_at: 10 }]);
    assert.equal(values.get(0), 0); assert.equal(values.get(1), false); assert.equal(values.get(2), "invalid");
    assert.equal(values.has(3), false); assert.equal(values.has(NaN), false);
    assert.equal(buildEndedAtByClientId(new Map([["invalid", { ended_at: "10" }]])).get(NaN), 10);
  });

  it("sticky ended entries override live appearance while null does not", () => {
    const row = { ID: 1, StartTime: now + 1, Round: 1, Matchs: { OB: "o" } };
    for (const ended of [0, false, "", "invalid"]) assert.equal(filterActiveClientMatches([row], { now, endedAtByClientId: new Map([[1, ended]]) }).endedList[0], row);
    assert.equal(filterActiveClientMatches([row], { now, endedAtByClientId: new Map([[1, null]]) }).list[0], row);
  });

  it("prefers own PM data and preserves the untrimmed historical lookup key", () => {
    const row = { ID: 1, StartTime: now, Matchs: { Polymarket: "p" } }, ended = { slug: "p", ended: true };
    const ctx = { now, platformMatches: present, endedPmSportByPolymarketLink: new Map([["p", ended]]) };
    assert.equal(filterActiveClientMatches([row], ctx).endedCount, 1);
    assert.equal(filterActiveClientMatches([{ ...row, PmSport: {} }], ctx).endedCount, 0);
    assert.equal(filterActiveClientMatches([row], { ...ctx, pmSportByClientId: new Map([[1, { slug: "p", status: "running" }]]) }).endedCount, 0);
    assert.equal(filterActiveClientMatches([{ ...row, Matchs: { Polymarket: " p " } }], ctx).endedCount, 0);
  });

  it("retains row aliases and order when partitioning without changing frozen inputs", () => {
    const live = Object.freeze({ ID: 1, StartTime: now + 1 }), ended = Object.freeze({ ID: 2, StartTime: now - ALL_SOURCES_GONE_MS });
    const input = Object.freeze([live, ended, live, ended]);
    const result = filterActiveClientMatches(input, { now });
    assert.deepEqual(result, { list: [live, live], endedList: [ended, ended], endedCount: 2 });
    assert.equal(result.list[0], live); assert.equal(result.endedList[0], ended); assert.notEqual(result.list, input);
  });

  it("keeps active ownership ahead of tombstones and rejects nonpositive owner IDs", () => {
    const rows = [{ id: 1, ended_at: 0, matchs: { OB: "o", PB: 0 } }, { id: 2, matchs: { OB: "o" } }, { id: 0, ended_at: 1, matchs: { RAY: "r" } }];
    assert.deepEqual([...buildEndedSourceTombstones(rows)], ["PB:0"]);
  });

  it("retains dynamic default time and existing malformed-input exceptions", () => {
    vi.useFakeTimers(); vi.setSystemTime(now);
    assert.equal(isClientMatchPmEnded({ StartTime: now, Matchs: { Polymarket: "p" }, pm_sport: { slug: "p", ended: true } }), true);
    assert.throws(() => allMapBetsClosed([null]), TypeError);
    assert.throws(() => buildEndedSourceTombstones([null]), TypeError);
    assert.throws(() => filterActiveClientMatches([], null), TypeError);
  });
});
