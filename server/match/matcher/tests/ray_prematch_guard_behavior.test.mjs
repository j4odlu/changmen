import assert from "node:assert/strict";
import { beforeEach, it, vi } from "vitest";
const storage = vi.hoisted(() => ({ saved: [], reads: [], writes: [], read: vi.fn(), write: vi.fn(), marker: Error("disk fixture") }));
vi.mock("@changmen/storage/json_file_store", () => ({ readJsonFile: storage.read, writeJsonFile: storage.write }));
const now = Date.UTC(2026, 9, 19, 0);
const payload = () => ({ id: "910001", status: 1, round: "bo3", start_time: "2026-10-19 09:00:00", team: [{ pos: 1, team_id: "h" }, { pos: 2, team_id: "a" }], odds: [1, 2, 3].flatMap(map => ["h", "a"].map((team, side) => ({ group_name: "获胜者", match_stage: `map${map}`, odds_group_id: map, odds_id: `${team}${map}`, team_id: team, status: map === 3 ? 5 : 1, win: map === 3 ? 1 - side : -1 }))) });
beforeEach(() => {
  vi.resetModules(); storage.saved = []; storage.reads = []; storage.writes = [];
  storage.read.mockReset().mockImplementation((name, fallback) => { storage.reads.push([name, fallback]); return storage.saved; });
  storage.write.mockReset().mockImplementation((name, data) => { storage.writes.push([name, data]); storage.saved = structuredClone(data); });
});
const load = () => import("../ray_prematch_result_guard.ts");
it("reads persistent IDs without initializing the closed cache", async () => {
  const risk = await load(); storage.saved = ["RAY:1"]; assert.deepEqual(risk.readRayRiskIds(), ["1"]); storage.saved = []; const row = { ID: 1, Matchs: { RAY: "1" } };
  assert.deepEqual(risk.filterRayRiskMatches([row], { persist: false }), [row]); assert.equal(storage.reads.length, 3); assert.equal(storage.writes.length, 0);
});
it("keeps persistent ID order, leading zeroes and exact RAY prefixes", async () => {
  const risk = await load(); storage.saved = ["RAY:02", "ray:3", "RAY:1", "RAY:02", "RAY:-1", "RAY:1.5", "RAY:4 ", "match:4", 7, null]; assert.deepEqual(risk.readRayRiskIds(), ["02", "1"]);
});
it("latches cached strings even after another process removes them from disk", async () => {
  const risk = await load(); storage.saved = ["RAY:1"]; risk.filterRayRiskMatches([], { persist: false }); storage.saved = []; const row = { ID: 7, Matchs: { RAY: "1" } };
  assert.deepEqual(risk.filterRayRiskMatches([row], { persist: false }), []); assert.equal(storage.writes.length, 0);
});
it("does not publish failed persistent additions to the closed cache", async () => {
  const risk = await load(); storage.write.mockImplementationOnce(() => { throw storage.marker; }); assert.throws(() => risk.observeRayMatchResult("910001", payload(), now), value => value === storage.marker);
  const row = { ID: 7, Matchs: { RAY: "910001" } }; assert.deepEqual(risk.filterRayRiskMatches([row], { persist: false }), [row]); risk.observeRayMatchResult("910001", payload(), now); assert.deepEqual(risk.filterRayRiskMatches([row], { persist: false }), []);
});
it("retries propagated match identities after a failed filter write", async () => {
  const risk = await load(); storage.saved = ["RAY:1"]; const rows = [{ ID: 7, Matchs: { RAY: "1", OB: "o" } }]; storage.write.mockImplementationOnce(() => { throw storage.marker; });
  assert.throws(() => risk.filterRayRiskMatches(rows), value => value === storage.marker); storage.saved = [];
  assert.deepEqual(risk.filterRayRiskMatches([{ ID: 7, Matchs: { OB: "o" } }], { persist: false }), [{ ID: 7, Matchs: { OB: "o" } }]);
  storage.saved = ["RAY:1"]; assert.deepEqual(risk.filterRayRiskMatches(rows), []); assert(storage.saved.includes("match:7")); assert(storage.saved.includes("OB:o"));
});
it("closes a reverse-ordered transitive chain before returning matches", async () => {
  const risk = await load(); storage.saved = ["RAY:1"];
  const normal = { ID: 4, Matchs: { OB: "safe" }, metadata: {} }, rows = [{ ID: 3, Matchs: { PM: "p" } }, { ID: 2, Matchs: { OB: "o", PM: "p" } }, normal, { ID: 1, Matchs: { RAY: "1", OB: "o" } }];
  assert.deepEqual(risk.filterRayRiskMatches(rows), [normal]); assert.equal(risk.filterRayRiskMatches(rows)[0], normal); assert.equal(storage.writes.length, 1); assert.equal(rows.length, 4);
});
it("computes propagation without retaining new associations in persist=false mode", async () => {
  const risk = await load(); storage.saved = ["RAY:1"]; assert.deepEqual(risk.filterRayRiskMatches([{ ID: 7, Matchs: { RAY: "1", OB: "o" } }], { persist: false }), []);
  const row = { ID: 7, Matchs: { OB: "o" } }; assert.deepEqual(risk.filterRayRiskMatches([row], { persist: false }), [row]); assert.equal(storage.writes.length, 0);
});
it("keeps wire aliases ahead of stored aliases with nullish rather than truthy fallback", async () => {
  const risk = await load(); storage.saved = ["match:8", "RAY:1"];
  const preferred = { ID: 0, id: 8, Matchs: {}, matchs: { RAY: "1" } }, fallback = { ID: null, id: 8, Matchs: null, matchs: { RAY: "1" } };
  assert.deepEqual(risk.filterRayRiskMatches([preferred, fallback], { persist: false }), [preferred]);
});
it("retains raw canonical ID spelling while validating numeric safety", async () => {
  const risk = await load(); storage.saved = ["match:07", "match:0", "match:9007199254740992"];
  const rows = [{ ID: "07" }, { ID: 7 }, { ID: 0 }, { ID: "9007199254740992" }]; assert.deepEqual(risk.filterRayRiskMatches(rows, { persist: false }), rows.slice(1));
});
it("retains zero and false source identities while skipping null and empty IDs", async () => {
  const risk = await load(); storage.saved = ["OB:0", "PM:false", "RAY:", "PB:null"];
  const rows = [{ Matchs: { OB: 0 } }, { Matchs: { PM: false } }, { Matchs: { RAY: "" } }, { Matchs: { PB: null } }]; assert.deepEqual(risk.filterRayRiskMatches(rows, { persist: false }), rows.slice(2));
});
it("retains malformed saved entries when the existing filter persists them", async () => {
  const risk = await load(); const object = { legacy: true }; storage.saved = [null, 7, object, "RAY:1"]; risk.filterRayRiskMatches([]); assert.deepEqual(storage.writes[0][1], ["RAY:1", null, 7, object]);
});
it("preserves separate saved-file and cache-initialization reads", async () => {
  const risk = await load(); storage.read.mockReturnValueOnce(["RAY:1"]).mockReturnValueOnce(["OB:o"]); assert.deepEqual(risk.filterRayRiskMatches([{ Matchs: { RAY: "1" } }, { Matchs: { OB: "o" } }], { persist: false }), []); assert.equal(storage.read.mock.calls.length, 2);
});
it("does not touch storage for non-anomalous native facts", async () => {
  const risk = await load(); const p = payload(); p.status = 2; assert.equal(risk.hasRayPrematchAnomaly("910001", p, now), false); risk.observeRayMatchResult("910001", p, now); assert.equal(storage.reads.length, 0); assert.equal(storage.writes.length, 0);
});
it("uses the explicit UTC+8 boundary and requires a strictly future start", async () => {
  const risk = await load(); const p = payload(), start = Date.UTC(2026, 9, 19, 1); assert.equal(risk.hasRayPrematchAnomaly("910001", p, start - 1), true); assert.equal(risk.hasRayPrematchAnomaly("910001", p, start), false); assert.equal(risk.hasRayPrematchAnomaly("910001", p, start + 1), false);
});
it("accepts numeric status coercion but keeps result win values exact", async () => {
  const risk = await load(); const p = payload(); p.status = "1"; for (const row of p.odds) row.status = String(row.status); assert.equal(risk.hasRayPrematchAnomaly("910001", p, now), true); p.odds[4].win = true; assert.equal(risk.hasRayPrematchAnomaly("910001", p, now), false);
});
it("preserves getter exceptions and stops before storage access", async () => {
  const risk = await load(), p = payload(); Object.defineProperty(p, "round", { get() { throw storage.marker; } }); assert.throws(() => risk.observeRayMatchResult("910001", p, now), value => value === storage.marker); assert.equal(storage.reads.length, 0);
});
it("returns a new result array with surviving row and metadata references intact", async () => {
  const risk = await load(), row = Object.freeze({ ID: 7, Matchs: Object.freeze({ OB: "o" }), metadata: {} }), rows = Object.freeze([row]); const out = risk.filterRayRiskMatches(rows, { persist: false }); assert.notEqual(out, rows); assert.equal(out[0], row); assert.equal(out[0].metadata, row.metadata);
});
it("retains malformed-input errors without adding runtime normalization", async () => {
  const risk = await load(); assert.throws(() => risk.filterRayRiskMatches([null], { persist: false }), TypeError); assert.throws(() => risk.filterRayRiskMatches([], null), TypeError); assert.equal(storage.writes.length, 0);
});
