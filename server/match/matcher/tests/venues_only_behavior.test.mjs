import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { snapshotFromVenuesOnly as isolate } from "../compose/io/venues_only.ts";

describe("venue-only isolation behavior preserved during TS migration", () => {
  it("removes exactly the three binding aliases regardless of their values", () => {
    for (const value of [undefined, null, 0, false, "", 7]) {
      const row = { SourceMatchID: "s", ClientMatchId: value, client_match_id: value, match_id: value, ClientMatchID: 99 };
      const out = isolate({ matches: { OB: { s: row } } }).matches.OB.s;
      for (const key of ["ClientMatchId", "client_match_id", "match_id"]) { assert.equal(Object.hasOwn(out, key), false); assert.equal(Object.hasOwn(row, key), true); }
      assert.equal(out.ClientMatchID, 99);
    }
  });
  it("clones each container and row shallowly while preserving nested references", () => {
    const nested = { odds: [1, 2] }, row = { SourceMatchID: "s", nested, ClientMatchId: 7 }, input = { matches: { OB: { s: row } } }, out = isolate(input);
    assert.notEqual(out, input); assert.notEqual(out.matches, input.matches); assert.notEqual(out.matches.OB, input.matches.OB); assert.notEqual(out.matches.OB.s, row); assert.equal(out.matches.OB.s.nested, nested);
  });
  it("retains raw data, odds, timers and extra snapshot fields by reference", () => {
    const input = { matches: {}, matchesRaw: { raw: true }, bets: { odds: [1] }, timers: {}, extra: { tag: 1 } }, out = isolate(input);
    for (const key of ["matchesRaw", "bets", "timers", "extra"]) assert.equal(out[key], input[key]);
  });
  it("resets all client-state fields with fresh containers on every invocation", () => {
    const input = { matches: {}, clientRows: [1], alignClientRows: [2], platformBindingsByClientId: new Map([[7, []]]), platformOverrides: { 7: {} }, _fromVenuesOnly: false }, a = isolate(input), b = isolate(input);
    assert.deepEqual(a.clientRows, []); assert.deepEqual(a.alignClientRows, []); assert.equal(a.platformBindingsByClientId, null); assert.deepEqual(a.platformOverrides, {}); assert.equal(a._fromVenuesOnly, true);
    assert.notEqual(a.clientRows, b.clientRows); assert.notEqual(a.clientRows, a.alignClientRows); assert.notEqual(a.platformOverrides, b.platformOverrides); assert.equal(input.clientRows.length, 1);
  });
  it("keeps an explicit matchesRaw property even when the input omits it", () => {
    const out = isolate({}); assert.equal(Object.hasOwn(out, "matchesRaw"), true); assert.equal(out.matchesRaw, undefined); assert.deepEqual(out.matches, {});
  });
  it("preserves getter order including repeated matches and matchesRaw reads", () => {
    const reads = [], input = {};
    for (const [key, value] of [["matches", {}], ["matchesRaw", {}], ["extra", 1]]) Object.defineProperty(input, key, { enumerable: true, get() { reads.push(key); return value; } });
    isolate(input); assert.deepEqual(reads, ["matches", "matches", "matchesRaw", "extra", "matchesRaw"]);
  });
  it("still reads enumerable row binding getters before deleting their copied values", () => {
    const error = Error("binding getter fixture"), row = Object.defineProperty({}, "ClientMatchId", { enumerable: true, get() { throw error; } });
    assert.throws(() => isolate({ matches: { OB: { s: row } } }), value => value === error);
  });
  it("ignores non-enumerable row fields and retains enumerable symbol metadata", () => {
    const symbol = Symbol("metadata"), value = {}, row = { SourceMatchID: "s", [symbol]: value };
    Object.defineProperty(row, "hidden", { value: 1 }); const out = isolate({ matches: { OB: { s: row } } }).matches.OB.s;
    assert.equal(Object.hasOwn(out, "hidden"), false); assert.equal(out[symbol], value);
  });
  it("skips primitive buckets and rows while preserving empty object buckets", () => {
    const out = isolate({ matches: { bad: "text", empty: {}, OB: { null: null, bool: false, number: 7, text: "row", valid: { SourceMatchID: "s" } } } });
    assert.deepEqual(out.matches, { empty: {}, OB: { valid: { SourceMatchID: "s" } } });
  });
  it("normalizes array bucket indices into object keys and spreads object-like rows", () => {
    const out = isolate({ matches: { OB: [{ SourceMatchID: "s", ClientMatchId: 7 }, null, ["value"]] } });
    assert.deepEqual(out.matches.OB, { 0: { SourceMatchID: "s" }, 2: { 0: "value" } }); assert.equal(Array.isArray(out.matches.OB), false);
  });
  it("does not copy inherited buckets or inherited row fields", () => {
    const matches = Object.assign(Object.create({ hidden: {} }), { OB: { s: Object.assign(Object.create({ inherited: 1 }), { SourceMatchID: "s" }) } });
    assert.deepEqual(isolate({ matches }).matches, { OB: { s: { SourceMatchID: "s" } } });
  });
  it("does not mutate frozen snapshots, buckets or rows", () => {
    const row = Object.freeze({ SourceMatchID: "s", ClientMatchId: 7 }), input = Object.freeze({ matches: Object.freeze({ OB: Object.freeze({ s: row }) }) });
    assert.equal(isolate(input).matches.OB.s.ClientMatchId, undefined); assert.equal(row.ClientMatchId, 7);
  });
  it("clones repeated row references independently but keeps their nested aliases", () => {
    const nested = {}, row = { SourceMatchID: "s", nested }, out = isolate({ matches: { OB: { first: row, second: row } } });
    assert.notEqual(out.matches.OB.first, out.matches.OB.second); assert.equal(out.matches.OB.first.nested, out.matches.OB.second.nested);
  });
  it("preserves malformed-root behavior without adding runtime defaults", () => {
    assert.throws(() => isolate(undefined), TypeError); assert.throws(() => isolate(null), TypeError);
    assert.equal(isolate("ab")[0], "a"); assert.deepEqual(isolate(false).matches, {});
  });
});
