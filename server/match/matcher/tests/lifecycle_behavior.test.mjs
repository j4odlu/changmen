import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { buildEndedSourceOwners, isEndedClientMatch, matchingPlatformSources } from "../lib/match_lifecycle.ts";

describe("lifecycle behavior preserved during TS migration", () => {
  it("uses nullish ended aliases and treats zero/false as ended markers", () => {
    for (const ended_at of [0, false, "0", " ", "invalid", NaN]) assert.equal(isEndedClientMatch({ ended_at }), true);
    assert.equal(isEndedClientMatch({ ended_at: "", endedAt: 123 }), false);
    assert.equal(isEndedClientMatch({ ended_at: null, endedAt: 123 }), true);
    assert.equal(isEndedClientMatch(undefined), false);
    assert.equal(isEndedClientMatch(null), false);
  });

  it("records finite positive owners and scalar zero sources without trimming", () => {
    const rows = [
      { id: "7", ended_at: 0, matchs: { OB: 0, PB: " p ", RAY: "", TF: null } },
      ...[0, -1, Infinity, "invalid"].map(id => ({ id, ended_at: 1, matchs: { IA: "i" } })),
    ];
    assert.deepEqual([...buildEndedSourceOwners(rows)], [["OB:0", 7], ["PB: p ", 7]]);
  });

  it("uses id and lower-case match aliases before upper-case alternatives", () => {
    assert.deepEqual([...buildEndedSourceOwners([{ id: "", ID: 7, ended_at: 1, matchs: { OB: "o" } }])], []);
    assert.deepEqual([...buildEndedSourceOwners([{ id: null, ID: 7, ended_at: 1, matchs: {}, Matchs: { OB: "o" } }])], []);
    assert.deepEqual([...buildEndedSourceOwners([{ ID: 7, endedAt: 1, Matchs: { OB: "o" } }])], [["OB:o", 7]]);
  });

  it("keeps last ended owner values in first-key order", () => {
    const rows = [{ id: 1, ended_at: 1, matchs: { OB: "o", RAY: "r" } }, { id: 2, ended_at: 2, matchs: { OB: "o" } }];
    assert.deepEqual([...buildEndedSourceOwners(rows)], [["OB:o", 2], ["RAY:r", 1]]);
  });

  it("lets active source claims override all duplicate history regardless of row order", () => {
    const old = { id: 1, ended_at: 1, matchs: { OB: "o" } }, restored = { id: 2, ended_at: null, matchs: { OB: "o" } };
    assert.equal(buildEndedSourceOwners([old, restored]).size, 0);
    assert.equal(buildEndedSourceOwners([restored, old]).size, 0);
    assert.equal(buildEndedSourceOwners([old, { ...restored, id: 0 }]).get("OB:o"), 1);
  });

  it("active bound IDs override an ended source claim even with different source ownership", () => {
    const native = { SourceMatchID: "o", ClientMatchId: "2" };
    const history = [{ id: 1, ended_at: 1, matchs: { OB: "o" } }, { id: 2 }];
    assert.equal(matchingPlatformSources({ OB: { original: native } }, history).OB.original, native);
    assert.deepEqual(matchingPlatformSources({ OB: { original: { ...native, ClientMatchId: 1 } } }, history), { OB: {} });
  });

  it("retains bound-ID nullish alias precedence and literal empty IDs", () => {
    const active = { id: 0 }, ended = { id: 1, ended_at: 1 };
    const empty = { SourceMatchID: "new", ClientMatchId: "", client_match_id: 1 };
    const fallback = { SourceMatchID: "new", ClientMatchId: null, client_match_id: 1 };
    const result = matchingPlatformSources({ OB: { empty, fallback } }, [active, ended]);
    assert.equal(result.OB.empty, empty); assert.equal(result.OB.fallback, undefined);
  });

  it("keeps Number(NaN) membership behavior for invalid or absent bound IDs", () => {
    const native = { SourceMatchID: "new" };
    assert.deepEqual(matchingPlatformSources({ OB: { key: native } }, [{ id: "invalid", ended_at: 1 }]), { OB: {} });
    const activeBound = { ...native, ClientMatchId: "invalid" };
    const result = matchingPlatformSources({ OB: { key: activeBound } }, [{ id: "invalid", ended_at: 1 }, { id: "invalid" }]);
    assert.equal(result.OB.key, activeBound);
  });

  it("selects source ID aliases and falls back to the bucket key only for nullish values", () => {
    const native = { source_match_id: "o" }, empty = { SourceMatchID: "", source_match_id: "o" }, byKey = {};
    const result = matchingPlatformSources({ OB: { alias: native, empty, o: byKey } }, [{ id: 1, ended_at: 1, matchs: { OB: "o" } }]);
    assert.deepEqual(Object.keys(result.OB), ["empty"]); assert.equal(result.OB.empty, empty);
  });

  it("creates fresh views while retaining source rows, nested references, array keys and empty buckets", () => {
    const metadata = {}, native = Object.freeze({ SourceMatchID: "o", metadata }), array = Object.freeze([native]);
    const input = Object.freeze({ OB: Object.freeze({ key: native }), RAY: array, PB: null });
    const result = matchingPlatformSources(input, Object.freeze([]));
    assert.notEqual(result, input); assert.notEqual(result.OB, input.OB);
    assert.equal(result.OB.key, native); assert.equal(result.OB.key.metadata, metadata);
    assert.equal(result.RAY[0], native); assert.equal(Array.isArray(result.RAY), false);
    assert.deepEqual(result.PB, {}); assert.equal(input.PB, null);
  });

  it("retains access order, early skips and malformed row exceptions", () => {
    const calls = [], invalid = { get id() { calls.push("id"); return 0; }, get matchs() { calls.push("matchs"); throw Error("unused"); } };
    assert.equal(buildEndedSourceOwners([invalid]).size, 0); assert.deepEqual(calls, ["id"]);
    assert.throws(() => buildEndedSourceOwners([null]), TypeError);
    assert.throws(() => matchingPlatformSources({ OB: { key: null } }, []), TypeError);
    assert.deepEqual(matchingPlatformSources(null, null), {});
  });
});
