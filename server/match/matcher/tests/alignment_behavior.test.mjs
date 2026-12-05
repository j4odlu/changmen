import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "vitest";
import { alignUnmatchedToClientMatches as align, buildExistingClientIdKeyIndex as reuse, resolveClientMatchIdKey as idKey, resolveClientMatchNameKey as nameKey, MERGE_ID_START_TIME_TOLERANCE_MS as idWindow, MERGE_START_TIME_TOLERANCE_MS as nameWindow } from "../ops/align_unmatched_to_client.ts";
import { setTeamPlugin } from "@changmen/match-identity/teams/team_key.js";

const START = 1_700_000_000_000;
const name = "match:name:3:alpha:beta", identity = "match:id:3:100:200";
const match = (extra = {}) => ({ SourceMatchID: "s", SourceGameID: "1", Home: "Alpha", Away: "Beta", HomeID: "h", AwayID: "a", StartTime: START, ...extra });
const client = (extra = {}) => ({ id: 7, game_id: "3", start_time: START, merge_key: name, matchs: {}, ...extra });
const mapped = () => setTeamPlugin({ lookupById: (_platform, id) => ({ h: "100", a: "200", "h@cs2": "100", "a@cs2": "200" })[id] });
beforeEach(() => setTeamPlugin(null));
afterEach(() => setTeamPlugin(null));

describe("alignment behavior preserved during TS migration", () => {
  it("retains the current shared 60-minute windows", () => { assert.equal(idWindow, 3_600_000); assert.equal(nameWindow, 3_600_000); });
  for (const mode of ["id", "name"]) it(`${mode} matching includes both window boundaries and excludes the next millisecond`, () => {
    if (mode === "id") mapped();
    const window = mode === "id" ? idWindow : nameWindow;
    for (const delta of [-window - 1, -window, window, window + 1]) {
      const m = match(), result = align({ TF: { s: m } }, [client({ merge_key: mode === "id" ? identity : name, start_time: START + delta })]);
      const expected = Math.abs(delta) <= window ? 1 : 0;
      assert.equal(result[mode === "id" ? "alignedById" : "alignedByName"], expected); assert.equal(m.ClientMatchId, expected ? 7 : undefined);
    }
  });
  it("keeps ID availability decisive even when no ID candidate passes filters", () => {
    mapped();
    for (const extra of [{ merge_key: name }, { merge_key: identity, game_id: "8" }, { merge_key: identity, start_time: START + idWindow + 1 }, { merge_key: identity, matchs: { TF: "other" } }]) {
      const m = match(); assert.deepEqual(align({ TF: { s: m } }, [client(extra), client({ id: 8 })]), { alignedById: 0, alignedByName: 0 }); assert.equal(m.ClientMatchId, undefined);
    }
  });
  it("falls back to names when only one team has an ID mapping", () => {
    setTeamPlugin({ lookupById: (_platform, id) => id === "h" ? "100" : null });
    const m = match(); assert.equal(align({ TF: { s: m } }, [client()]).alignedByName, 1);
  });
  it("permits missing times for ID matches and rejects them for name matches", () => {
    for (const missing of [undefined, null, "", 0, "invalid"]) for (const mode of ["id", "name"]) {
      setTeamPlugin(null); if (mode === "id") mapped(); const m = match({ StartTime: missing });
      const result = align({ TF: { s: m } }, [client({ merge_key: mode === "id" ? identity : name })]);
      assert.equal(result[mode === "id" ? "alignedById" : "alignedByName"], mode === "id" ? 1 : 0);
    }
  });
  it("treats non-null and nonempty ended markers including zero and false as sticky ended", () => {
    mapped(); for (const ended_at of [0, false, "0", 1, {}]) {
      const cm = client({ merge_key: identity, ended_at }), m = match();
      assert.deepEqual(align({ TF: { s: m } }, [cm]), { alignedById: 0, alignedByName: 0 }); assert.equal(reuse([cm], {}).size, 0);
    }
  });
  it("retains nullish ended aliases and an explicit empty primary marker", () => {
    mapped();
    for (const [ended_at, endedAt, active] of [[null, 1, false], [undefined, 0, false], ["", 1, true], [null, "", true]]) {
      const m = match(), cm = client({ merge_key: identity, ended_at, endedAt });
      assert.equal(align({ TF: { s: m } }, [cm]).alignedById, active ? 1 : 0); assert.equal(reuse([cm], {}).size, active ? 1 : 0);
    }
  });
  it("leaves existing bindings intact including zero, false, NaN and whitespace", () => {
    for (const ClientMatchId of [0, false, NaN, -1, " ", 99]) {
      const m = match({ ClientMatchId, client_match_id: 44, match_id: 55 }); align({ TF: { s: m } }, [client()]);
      assert(Object.is(m.ClientMatchId, ClientMatchId)); assert.equal(m.client_match_id, 44); assert.equal(m.match_id, 55);
    }
  });
  it("retains nullish binding alias precedence including empty primary values", () => {
    const empty = match({ ClientMatchId: "", client_match_id: 99, match_id: 88 });
    assert.equal(align({ TF: { s: empty } }, [client()]).alignedByName, 1); assert.deepEqual([empty.ClientMatchId, empty.client_match_id, empty.match_id], [7, 7, 7]);
    const linked = match({ ClientMatchId: null, client_match_id: 0 }); assert.equal(align({ TF: { s: linked } }, [client()]).alignedByName, 0);
  });
  it("skips falsy source IDs but allows their textual equivalents", () => {
    for (const SourceMatchID of [undefined, null, "", 0, false]) assert.equal(align({ TF: { s: match({ SourceMatchID }) } }, [client()]).alignedByName, 0);
    assert.equal(align({ TF: { s: match({ SourceMatchID: "0" }) } }, [client()]).alignedByName, 1);
  });
  it("checks existing platform slots without trimming or truthiness replacement", () => {
    for (const [slot, canAlign] of [[null, true], [undefined, true], ["", true], ["s", true], [0, false], [false, false], [" s ", false]]) {
      assert.equal(align({ TF: { s: match() } }, [client({ matchs: { TF: slot } })]).alignedByName, canAlign ? 1 : 0);
    }
    assert.equal(align({ TF: { s: match() } }, [client({ matchs: Object.create({ TF: "other" }) })]).alignedByName, 0);
  });
  it("chooses nearest start time then the numerically smaller ID on ties", () => {
    const m = match(), rows = [client({ id: 10, start_time: START + 1000 }), client({ id: "2", start_time: START - 1000 }), client({ id: 1, start_time: START + 2000 })];
    align({ TF: { s: m } }, rows); assert.equal(m.ClientMatchId, 2);
  });
  it("uses numeric ID tie breaks when ID candidates have no usable times", () => {
    mapped(); const m = match({ StartTime: null }); align({ TF: { s: m } }, [client({ id: 10, merge_key: identity, start_time: null }), client({ id: 2, merge_key: identity, start_time: null })]); assert.equal(m.ClientMatchId, 2);
  });
  it("deduplicates numerically equal client IDs before ranking and preserves the first row", () => {
    const m = match(); align({ TF: { s: m } }, [client({ id: 7, start_time: START + 3000 }), client({ id: "7", start_time: START }), client({ id: 8, start_time: START + 1000 })]); assert.equal(m.ClientMatchId, 8);
  });
  it("requires exact textual game ID equality", () => {
    for (const game_id of ["03", " 3", null, undefined]) assert.equal(align({ TF: { s: match() } }, [client({ game_id })]).alignedByName, 0);
    assert.equal(align({ TF: { s: match() } }, [client({ game_id: 3 })]).alignedByName, 1);
  });
  it("writes all three aliases in place and preserves row, bucket and client references", () => {
    const m = match(), bucket = { s: m }, matches = { TF: bucket }, cm = client(), rows = [cm]; const before = structuredClone(rows);
    align(matches, rows); assert.equal(matches.TF, bucket); assert.equal(matches.TF.s, m); assert.deepEqual([m.ClientMatchId, m.client_match_id, m.match_id], [7, 7, 7]); assert.deepEqual(rows, before); assert.equal(rows[0], cm);
  });
  it("preserves unchecked ID conversion during alignment while reuse rejects non-finite IDs", () => {
    const cm = client({ id: "bad" }), m = match(); align({ TF: { s: m } }, [cm]); assert(Number.isNaN(m.ClientMatchId)); assert.equal(reuse([client({ id: "bad", merge_key: identity })], {}).size, 0);
  });
  it("returns stored keys without reading platform bindings", () => {
    const cm = client({ merge_key: identity }); Object.defineProperty(cm, "matchs", { get() { throw Error("must not read"); } }); assert.equal(idKey(cm, {}), identity);
    cm.merge_key = name; assert.equal(nameKey(cm, {}), name);
  });
  it("resolves binding keys using direct bucket keys first and source-ID scan second", () => {
    const cm = client({ merge_key: "", matchs: { TF: "linked" } });
    const direct = match({ SourceMatchID: "different", Home: "Direct", Away: "Choice" });
    assert.equal(nameKey(cm, { TF: { linked: direct, other: match({ SourceMatchID: "linked" }) } }), "match:name:3:choice:direct");
    assert.equal(nameKey(cm, { TF: [match({ SourceMatchID: "linked" })] }), name);
  });
  it("keeps null-row scan failures rather than filtering malformed buckets", () => {
    assert.throws(() => nameKey(client({ merge_key: "", matchs: { TF: "linked" } }), { TF: [null, match({ SourceMatchID: "linked" })] }), TypeError);
  });
  it("uses title/game aliases only after platform lookups fail", () => {
    assert.equal(nameKey({ id: 7, Title: "Alpha vs Beta", GameID: "3" }, {}), name);
    assert.equal(nameKey({ id: 7, title: "Alpha vs Beta", game_id: "3", matchs: { TF: "missing" } }, {}), name);
  });
  it("stores full and base ID keys with first-wins ordering and finite zero IDs", () => {
    const full = identity + "@123";
    const map = reuse([client({ id: 0, merge_key: full }), client({ id: 9, merge_key: identity + "@456" }), client({ id: 8, merge_key: full, ended_at: 0 })], {});
    assert.deepEqual([...map], [[full, 0], [identity, 0], [identity + "@456", 9]]);
  });
  it("matches a time-suffixed stored ID through its base key", () => {
    mapped(); const m = match(); assert.equal(align({ TF: { s: m } }, [client({ merge_key: identity + "@123" })]).alignedById, 1);
  });
  it("normalizes PB IDs before team lookup and preserves team orientation", () => {
    mapped(); const m = match({ SourceGameID: "cs-go", HomeID: "a", AwayID: "h", Home: "Beta", Away: "Alpha" });
    assert.equal(align({ PB: { s: m } }, [client({ merge_key: identity })]).alignedById, 1);
  });
  it("supports array buckets and skips placeholder team names", () => {
    const m = match(); assert.equal(align({ TF: [m] }, [client()]).alignedByName, 1);
    assert.equal(align({ TF: { s: match({ Home: "TBD" }) } }, [client()]).alignedByName, 0);
  });
  it("preserves earlier mutations when assigning a later frozen row throws", () => {
    const first = match(), second = Object.freeze(match({ SourceMatchID: "second" }));
    assert.throws(() => align({ TF: { first, second } }, [client()]), TypeError); assert.equal(first.match_id, 7);
  });
  it("returns early without reading client rows when matches are absent", () => {
    const rows = [Object.defineProperty({}, "merge_key", { get() { throw Error("must not read"); } })];
    assert.deepEqual(align(null, rows), { alignedById: 0, alignedByName: 0 }); assert.deepEqual(align({}, []), { alignedById: 0, alignedByName: 0 });
  });
});
