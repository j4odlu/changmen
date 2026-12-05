import path from "node:path";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
const disk = vi.hoisted(() => Object.fromEntries(["existsSync", "readFileSync", "mkdirSync", "writeFileSync", "renameSync", "unlinkSync"].map(name => [name, vi.fn()])));
vi.mock("node:fs", () => ({ default: disk }));
vi.mock("../shared/storage_paths.js", () => ({ ESPORT_DATA_DIR: "E:/synthetic-sport-data" }));
import * as projection from "./sport_venue_ingest.js";
let cache;
beforeEach(async () => {
  vi.resetModules(); for (const fn of Object.values(disk)) fn.mockReset();
  disk.existsSync.mockReturnValue(false); vi.spyOn(Date, "now").mockReturnValue(1000000);
  vi.stubEnv("SPORT_LIST_DISK_TTL_MS", "100"); vi.spyOn(console, "warn").mockImplementation(() => {});
  cache = await import("./sport_list_cache.js");
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
const row = (source = {}, bet = {}, match = {}) => ({ ID: 1, Game: "mlb", StartTime: "1700000000000", Matchs: { OB: "one" }, Bets: [{ ID: 7, HomeName: "A", AwayName: "B", Sources: { OB: { BetID: "bet", HomeOdds: 1.9, AwayOdds: 2.1, ...source } }, ...bet }], ...match });

it("projects sport rows with the existing numeric fields and a single captured timestamp", () => {
  const output = projection.clientMatchDtosToSportVenueRows("baseball", [row()]);
  expect(output.matches[0]).toMatchObject({ sport: "baseball", venue: "OB", source_match_id: "one", match_id: null, start_time: 1700000000000, synced_at: 1000000 });
  expect(output.bets[0]).toMatchObject({ source_bet_id: "bet", market_code: "moneyline", line: null, map: 0, home_odds: 1.9, is_locked: false, updated_at: 1000000 });
});
it("retains raw team values while converting display strings and source IDs", () => {
  const name = { raw: true }, id = { value: 7 }, output = projection.clientMatchDtosToSportVenueRows("football", [row({ HomeID: id }, { HomeName: name })]);
  expect(output.matches[0].home).toBe("[object Object]"); expect(output.matches[0].home_id).toBe("[object Object]");
  expect(output.matches[0].teams[0].name).toBe(name); expect(output.matches[0].teams[0].id).toBe(id);
});
it("deduplicates matches and bets independently and retains the first encountered rows", () => {
  const first = row({ Status: "Locked", HomeOdds: 0 }), second = row({ HomeOdds: 9 }, { HomeName: "Later" });
  const output = projection.clientMatchDtosToSportVenueRows("football", [first, second, row({ BetID: "other" })]);
  expect(output.matches).toHaveLength(1); expect(output.matches[0].home).toBe("A"); expect(output.bets).toHaveLength(2);
  expect(output.bets[0].home_odds).toBe(0); expect(output.bets[0].is_locked).toBe(true);
});
it("source match IDs use venue then source key then BetID then match ID with nullish precedence", () => {
  const output = projection.clientMatchDtosToSportVenueRows("football", [row({ Type: "Alias" }, {}, { Matchs: { Alias: null, OB: 0 } })]);
  expect(output.matches[0]).toMatchObject({ venue: "Alias", source_match_id: "0" });
  expect(projection.clientMatchDtosToSportVenueRows("football", [row({}, {}, { Matchs: { OB: "" } })]).matches).toEqual([]);
});
it("source bet IDs retain truthy fallback and generated moneyline suffix", () => {
  const result = projection.clientMatchDtosToSportVenueRows("football", [row({ BetID: 0 }, { ID: 0 })]);
  expect(result.bets[0].source_bet_id).toBe("one-ml");
});
it("line conversion is finite-only while start time and odds retain existing non-finite behavior", () => {
  const result = projection.clientMatchDtosToSportVenueRows("football", [row({ HomeOdds: Infinity, AwayOdds: "2" }, { Line: Infinity, Map: -1 }, { StartTime: "bad" })]);
  expect(result.matches[0].start_time).toBeNaN(); expect(result.bets[0]).toMatchObject({ home_odds: Infinity, line: null, map: -1, is_locked: false });
});
it("Locked status is case-insensitive and invalid odds independently lock a bet", () => {
  expect(projection.clientMatchDtosToSportVenueRows("football", [row({ Status: "LOCKED" })]).bets[0].is_locked).toBe(true);
  expect(projection.clientMatchDtosToSportVenueRows("football", [row({ HomeOdds: -1 })]).bets[0].is_locked).toBe(true);
});
it("null list entries and absent sources remain skipped without generating match rows", () => {
  expect(projection.clientMatchDtosToSportVenueRows("football", [null, {}, { Bets: [{ Sources: { OB: null } }] }])).toEqual({ matches: [], bets: [] });
});
it("team normalization retains apostrophe removal, ampersand expansion, CJK and existing unsupported-character removal", () => {
  expect(projection.normTeamName("  A's & B´S / 中国 🏀 ")).toBe("as and bs 中国");
  expect(projection.normTeamName(0)).toBe(""); expect(projection.normTeamName("Équipe")).toBe("quipe");
});
it("time buckets retain floor behavior and pair keys remain order-independent with existing invalid-time handling", () => {
  expect(projection.startTimeBucket(-1)).toBe(-1); expect(projection.startTimeBucket(Infinity)).toBe(Infinity);
  expect(projection.sportPairKey("B", "A", 3600000)).toBe(projection.sportPairKey("A", "B", 3600000));
  expect(projection.sportPairKey("A", "B", 0)).toBeNull(); expect(projection.sportPairKey("A", "B", Infinity)).toBe("a|b|Infinity");
});
it("sport merged IDs retain deterministic hashing and the existing numeric range", () => {
  const id = projection.sportMergedMatchId("baseball", "a|b|one");
  expect(id).toBe(projection.sportMergedMatchId("baseball", "a|b|one")); expect(id).toBeGreaterThanOrEqual(700000000); expect(id).toBeLessThan(790000000);
  expect(id).not.toBe(projection.sportMergedMatchId("football", "a|b|one"));
});
it("cache keys are trimmed/lowercased and paths remain under the sport directory", () => {
  expect(cache.sportListCachePath(" MLB ")).toBe(path.resolve("E:/synthetic-sport-data/sport/mlb/match_list.json"));
  for (const key of ["../mlb", "client_matches", "some-esport", "", "1mlb", "a".repeat(65)]) expect(() => cache.sportListCachePath(key)).toThrow(/invalid|refused/);
});
it("missing cache files return null without a disk read", () => {
  expect(cache.readSportListCache("mlb")).toBeNull(); expect(disk.readFileSync).not.toHaveBeenCalled();
});
it("cache snapshots retain Number conversion, raw rows and requested cache key", () => {
  disk.existsSync.mockReturnValue(true); disk.readFileSync.mockReturnValue('{"at":"999999","cacheKey":"other","rows":[null,7,{"raw":true}]}');
  expect(cache.readSportListCache(" MLB ")).toEqual({ at: 999999, cacheKey: "mlb", rows: [null, 7, { raw: true }] });
});
it("invalid snapshot JSON, zero timestamps and non-array rows retain null results", () => {
  disk.existsSync.mockReturnValue(true);
  for (const raw of ["broken", "null", '{"at":0,"rows":[]}', '{"at":1,"rows":{}}']) { disk.readFileSync.mockReturnValue(raw); expect(cache.readSportListCache("mlb")).toBeNull(); }
});
it("read existence errors propagate outside the read catch while read failures are logged and swallowed", () => {
  const error = Error("disk failed"); disk.existsSync.mockImplementationOnce(() => { throw error; }); expect(() => cache.readSportListCache("mlb")).toThrow(error);
  disk.existsSync.mockReturnValue(true); disk.readFileSync.mockImplementationOnce(() => { throw error; }); expect(cache.readSportListCache("mlb")).toBeNull(); expect(console.warn).toHaveBeenCalled();
});
it("writes retain mkdir, temporary write and rename order and the existing serialized payload", () => {
  const trace = []; for (const name of ["mkdirSync", "writeFileSync", "renameSync"]) disk[name].mockImplementation(() => trace.push(name));
  cache.writeSportListCache(" MLB ", [{ ID: 1 }], "raw-time"); expect(trace).toEqual(["mkdirSync", "writeFileSync", "renameSync"]);
  const file = cache.sportListCachePath("mlb"); expect(disk.writeFileSync).toHaveBeenCalledWith(`${file}.${process.pid}.tmp`, '{"at":"raw-time","cacheKey":"mlb","rows":[{"ID":1}]}', "utf8"); expect(disk.renameSync).toHaveBeenCalledWith(`${file}.${process.pid}.tmp`, file);
});
it("non-array writes skip cache-key validation and all filesystem operations", () => {
  expect(cache.writeSportListCache("../bad", {})).toBeUndefined(); expect(disk.mkdirSync).not.toHaveBeenCalled();
});
it("write failures propagate and do not rename a failed temporary write", () => {
  const error = Error("write failed"); disk.writeFileSync.mockImplementationOnce(() => { throw error; });
  expect(() => cache.writeSportListCache("mlb", [])).toThrow(error); expect(disk.renameSync).not.toHaveBeenCalled();
});
it("clear only unlinks existing cache files and retains swallowed filesystem errors", () => {
  cache.clearSportListCache("mlb"); expect(disk.unlinkSync).not.toHaveBeenCalled(); disk.existsSync.mockReturnValue(true); cache.clearSportListCache("mlb"); expect(disk.unlinkSync).toHaveBeenCalledOnce();
  disk.existsSync.mockImplementationOnce(() => { throw Error("exists failed"); }); expect(cache.clearSportListCache("mlb")).toBeUndefined(); expect(console.warn).toHaveBeenCalled();
});
it("invalid cache paths still throw before clear's filesystem catch", () => {
  expect(() => cache.clearSportListCache("../bad")).toThrow(/invalid/); expect(console.warn).not.toHaveBeenCalled();
});
it("TTL accepts the exact boundary, future timestamps and raw TTL coercion", () => {
  disk.existsSync.mockReturnValue(true); disk.readFileSync.mockReturnValue('{"at":999900,"rows":[]}');
  expect(cache.readFreshSportListCache("mlb")).not.toBeNull(); expect(cache.readFreshSportListCache("mlb", 99)).toBeNull(); expect(cache.readFreshSportListCache("mlb", "100")).not.toBeNull();
  disk.readFileSync.mockReturnValue('{"at":1000001,"rows":[]}'); expect(cache.readFreshSportListCache("mlb", 0)).not.toBeNull();
});
it("disk TTL configuration retains module-time numeric fallback including negative values", async () => {
  expect(cache.SPORT_DISK_TTL_MS).toBe(100); vi.stubEnv("SPORT_LIST_DISK_TTL_MS", "0"); vi.resetModules(); expect((await import("./sport_list_cache.js")).SPORT_DISK_TTL_MS).toBe(600000);
  vi.stubEnv("SPORT_LIST_DISK_TTL_MS", "-1"); vi.resetModules(); expect((await import("./sport_list_cache.js")).SPORT_DISK_TTL_MS).toBe(-1);
});
