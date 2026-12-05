import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ meta: vi.fn(), matches: vi.fn(), bets: vi.fn(), timers: vi.fn(), client: vi.fn(), invalidateClient: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchPlatformCollectorMeta: mocks.meta, fetchPlatformMatches: mocks.matches, fetchPlatformBets: mocks.bets, fetchLiveTimers: mocks.timers }));
vi.mock("@changmen/db/client_match_snapshot.js", () => ({ loadClientMatchSnapshot: mocks.client, invalidateClientMatchSnapshot: mocks.invalidateClient }));
import { configureMatcherRuntime, setEmbeddedMatcher } from "../runtime_ports.ts";
import { fetchMatcherRdsSnapshot as fetchSnapshot, invalidateMatcherRdsSnapshot as invalidate, getMatcherRdsSnapshotCacheStats as stats, mergePlatformMatchesSnapshot as mergeMatches, mergeBetsSnapshotRdsTruth as mergeBets, enrichMatchesRawWithDbBindings as enrich } from "../ops/rds_snapshot_cache.ts";
const meta = marker => ({ platformMatches: { count: 1, marker }, platformBets: { count: 1, marker }, liveTimers: { count: 0, marker } });
beforeEach(() => {
  vi.restoreAllMocks(); vi.unstubAllGlobals();
  for (const mock of Object.values(mocks)) mock.mockReset();
  configureMatcherRuntime(); setEmbeddedMatcher(false); invalidate(); mocks.invalidateClient.mockClear();
  vi.spyOn(Date, "now").mockReturnValue(1800000000000);
  vi.spyOn(console, "log").mockImplementation(() => {}); vi.spyOn(console, "warn").mockImplementation(() => {});
  mocks.meta.mockResolvedValue(meta(1)); mocks.matches.mockResolvedValue({ OB: [{ SourceMatchID: "o", ClientMatchId: 7, tag: { revision: 1 } }] });
  mocks.bets.mockResolvedValue({ "OB:o": { bets: [1] } }); mocks.timers.mockResolvedValue({});
  mocks.client.mockResolvedValue({ version: "v1", rows: [{ id: 7, ended_at: null }] });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); configureMatcherRuntime(); setEmbeddedMatcher(false); });

describe("snapshot cache behavior preserved during TS migration", () => {
  it("hot matches refresh only existing RDS IDs and retain untouched row references", () => {
    const kept = { SourceMatchID: "keep" }, rds = { OB: [{ SourceMatchID: "o", ClientMatchId: 7 }, kept] };
    const merged = mergeMatches(rds, { OB: [{ SourceMatchID: "gone" }, { SourceMatchID: "o", ClientMatchId: 99, tag: "hot" }], RAY: [{ SourceMatchID: "new" }] });
    assert.equal(merged.RAY, undefined); assert.deepEqual(merged.OB.map(row => row.SourceMatchID), ["o", "keep"]);
    assert.equal(merged.OB[0].ClientMatchId, 7); assert.equal(merged.OB[0].client_match_id, 7); assert.equal(merged.OB[0].match_id, 7); assert.equal(merged.OB[1], kept);
  });
  it("preserves duplicate hot rows and last RDS duplicate precedence", () => {
    const result = mergeMatches({ OB: [{ SourceMatchID: "o", marker: 1 }, { SourceMatchID: "o", marker: 2 }] }, { OB: [{ SourceMatchID: "o" }, { SourceMatchID: "o" }] });
    assert.equal(result.OB.length, 2); assert.deepEqual(result.OB.map(row => row.marker), [2, 2]);
  });
  it("keeps numeric link coercion, zero IDs and nullish alias precedence", () => {
    const result = mergeMatches({ OB: [{ source_match_id: "0", ClientMatchId: 0 }, { SourceMatchID: "x", ClientMatchId: "", client_match_id: 9 }] }, { OB: [{ SourceMatchID: 0, ClientMatchId: 99 }, { SourceMatchID: "x", match_id: 8 }] });
    assert.equal(result.OB[0].match_id, 0); assert.equal(result.OB[1].match_id, 8);
  });
  it("no hot data returns the original RDS object without cloning", () => {
    const rds = { OB: [] }, bets = { "OB:o": [] };
    assert.equal(mergeMatches(rds, null), rds); assert.equal(mergeBets(bets, {}, {}), bets);
  });
  it("hot bet keys use the first colon and only active RDS match IDs", () => {
    const active = { OB: [{ SourceMatchID: "o:extra" }] }, replacement = { bets: [2] }, untouched = { bets: [1] };
    const result = mergeBets({ "OB:o:extra": untouched, "RAY:r": untouched }, { "OB:o:extra": replacement, "OB:gone": 1, ":bad": 2, bad: 3 }, active);
    assert.equal(result["OB:o:extra"], replacement); assert.equal(result["RAY:r"], untouched); assert.equal(result["OB:gone"], undefined);
  });
  it("enrichment changes matched row references in place and accepts finite zero/negative IDs", () => {
    const old = { SourceMatchID: "o", tag: {} }, data = { OB: [old] };
    assert.equal(enrich(data, new Map([[0, [{ platform: "OB", source_match_id: "o" }]], [-1, [{ platform: "OB", source_match_id: "o" }]], [NaN, [{ platform: "OB", source_match_id: "o" }]]])), data);
    assert.notEqual(data.OB[0], old); assert.equal(data.OB[0].tag, old.tag); assert.equal(data.OB[0].match_id, -1); assert.equal(old.match_id, undefined);
  });
  it("stable signatures reuse cached platform data while returning independent clones", async () => {
    const first = await fetchSnapshot(); first.matchesRaw.OB[0].tag.revision = 99; first.bets["OB:o"].bets.push(2);
    const second = await fetchSnapshot(); assert.equal(mocks.matches.mock.calls.length, 1); assert.equal(mocks.bets.mock.calls.length, 1); assert.equal(mocks.client.mock.calls.length, 2);
    assert.equal(second.matchesRaw.OB[0].tag.revision, 1); assert.deepEqual(second.bets["OB:o"].bets, [1]);
    assert.equal(second.clientRows, second.alignClientRows); assert.equal(second.clientMatchVersion, "v1");
    assert.deepEqual(stats().map(row => row.hits), [1, 1, 1]);
  });
  it("signature changes invalidate reads including link count and linked marker", async () => {
    await fetchSnapshot(); const next = meta(1); next.platformMatches.linkedCount = 1; mocks.meta.mockResolvedValue(next); await fetchSnapshot();
    assert.equal(mocks.matches.mock.calls.length, 2); next.platformMatches.linkedMarker = 2; await fetchSnapshot(); assert.equal(mocks.matches.mock.calls.length, 3);
    assert.equal(mocks.bets.mock.calls.length, 1);
  });
  it("missing meta does not create cache hits, even for repeated nonempty values", async () => {
    mocks.meta.mockResolvedValue(null); await fetchSnapshot(); await fetchSnapshot(); assert.equal(mocks.matches.mock.calls.length, 2);
  });
  it("positive meta count with an empty read falls back to previous cache without replacing it", async () => {
    await fetchSnapshot(); mocks.meta.mockResolvedValue(meta(2)); mocks.matches.mockResolvedValue({});
    const result = await fetchSnapshot(); assert.equal(result.matchesRaw.OB[0].SourceMatchID, "o");
    assert.match(console.warn.mock.calls[0][0], /using previous cache/); assert.equal(stats().find(row => row.key === "platformMatches").hits, 0);
  });
  it("empty critical snapshots without prior cache reject for positive count or missing meta", async () => {
    mocks.matches.mockResolvedValue({}); await assert.rejects(fetchSnapshot(), /empty but meta count=1/);
    invalidate(); mocks.meta.mockResolvedValue(null); await assert.rejects(fetchSnapshot(), /empty and meta unavailable/);
  });
  it("zero meta count permits an empty authoritative snapshot", async () => {
    mocks.meta.mockResolvedValue({ platformMatches: { count: 0 }, platformBets: { count: 0 }, liveTimers: { count: 0 } }); mocks.matches.mockResolvedValue({}); mocks.bets.mockResolvedValue({});
    assert.deepEqual((await fetchSnapshot()).matchesRaw, {});
  });
  it("missing client snapshot rejects even when platform reads succeed", async () => {
    mocks.client.mockResolvedValue(null); await assert.rejects(fetchSnapshot(), /clientMatches RDS snapshot unavailable/);
  });
  it("standalone overlays hot matches/bets and shallow timers without resurrecting removed data", async () => {
    configureMatcherRuntime({ getCollectorHotSnapshot: () => ({ hasMatches: true, hasBets: true, hasTimers: true, matchesRaw: { OB: [{ SourceMatchID: "o", tag: "hot" }, { SourceMatchID: "gone" }] }, bets: { "OB:o": [2], "OB:gone": [3] }, timers: { shared: { hot: true } } }) });
    mocks.timers.mockResolvedValue({ old: 1, shared: { original: true } });
    const value = await fetchSnapshot(); assert.equal(value.matchesRaw.OB.length, 1); assert.equal(value.matchesRaw.OB[0].ClientMatchId, 7); assert.deepEqual(value.bets["OB:o"], [2]); assert.equal(value.bets["OB:gone"], undefined);
    assert.deepEqual(value.timers, { old: 1, shared: { hot: true } });
  });
  it("embedded full mode still reads RDS and clones client rows while keeping their shared alias", async () => {
    const rows = [{ id: 7 }]; mocks.client.mockResolvedValue({ version: "v1", rows }); setEmbeddedMatcher(true);
    configureMatcherRuntime({ getCollectorFullSnapshot: () => ({ hasMatches: true, matchesRaw: { OB: [{ SourceMatchID: "gone" }] } }) });
    const value = await fetchSnapshot(); assert.equal(mocks.matches.mock.calls.length, 1); assert.equal(value.matchesRaw.OB[0].SourceMatchID, "o");
    assert.notEqual(value.clientRows, rows); assert.equal(value.clientRows, value.alignClientRows);
  });
  it("embedded timers-only snapshots fall back, invalidating platform and client caches", async () => {
    await fetchSnapshot(); setEmbeddedMatcher(true); configureMatcherRuntime({ getCollectorFullSnapshot: () => ({ hasTimers: true, timers: { ignored: 1 } }) });
    const value = await fetchSnapshot(); assert.equal(mocks.matches.mock.calls.length, 2); assert.equal(mocks.invalidateClient.mock.calls.length, 1); assert.deepEqual(value.timers, {});
  });
  it("targeted invalidation preserves unrelated entries and client invalidation rules", async () => {
    await fetchSnapshot(); invalidate(["platformMatches"]); assert.equal(mocks.invalidateClient.mock.calls.length, 0); assert.deepEqual(stats().map(row => row.key), ["platformBets", "liveTimers"]);
    invalidate(["clientMatches"]); assert.equal(mocks.invalidateClient.mock.calls.length, 1); invalidate(); assert.equal(mocks.invalidateClient.mock.calls.length, 2); assert.deepEqual(stats(), []);
  });
  it("JSON clone fallback preserves its legacy undefined/NaN conversion", async () => {
    vi.stubGlobal("structuredClone", undefined); mocks.matches.mockResolvedValue({ OB: [{ SourceMatchID: "o", absent: undefined, number: NaN }] });
    const row = (await fetchSnapshot()).matchesRaw.OB[0]; assert.equal(Object.hasOwn(row, "absent"), false); assert.equal(row.number, null);
  });
});
