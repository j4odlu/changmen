import { beforeEach, afterEach, expect, it, vi } from "vitest";
const ports = vi.hoisted(() => ({ fetch: vi.fn(), clear: vi.fn(), disk: vi.fn() }));
vi.mock("./sport_gamma_fetch.js", () => ({ fetchSportAsClientMatchDtos: ports.fetch, clearSportGammaCache: ports.clear }));
vi.mock("./sport_list_cache.js", () => ({ readSportListCache: ports.disk }));
let football, mlb, nba, tennis;
const now = 1700000000000;
beforeEach(async () => {
  vi.resetModules(); for (const fn of Object.values(ports)) fn.mockReset(); ports.fetch.mockResolvedValue([]); ports.disk.mockReturnValue(null);
  vi.stubEnv("PM_FOOTBALL_COLLECTOR_OWNED", ""); vi.stubEnv("FOOTBALL_GAMMA_LIVE_BUDGET_MS", ""); vi.spyOn(Date, "now").mockReturnValue(now);
  [football, mlb, nba, tennis] = await Promise.all([import("./football_gamma_fetch.js"), import("./mlb_gamma_fetch.js"), import("./nba_gamma_fetch.js"), import("./tennis_gamma_fetch.js")]);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it("football defaults retain Soccer tag, unknown league fallback and time/budget settings", () => {
  expect(football.FOOTBALL_CACHE_KEY).toBe("soccer6"); expect(football.FOOTBALL_OPTS).toMatchObject({ tagIds: ["100350"], gameCode: "unknown_fb", lineMarkets: true, idBase: 800000000, cacheKey: "soccer6", logTag: "footballGamma", pastMs: 4 * 3600000, futureMs: 6 * 3600000, preferUpcoming: true, liveBudgetMs: 12000 });
  expect(football.FOOTBALL_OPTS.leagueGameCodes).not.toContain("unknown_fb"); expect(football.FOOTBALL_OPTS.sportKey).toEqual(expect.arrayContaining(["epl", "col", "copaam"]));
});
it("football passes the same exported options and original runtime to the shared fetcher", async () => {
  const runtime = { forceRefresh: false, marker: {} }, rows = [{}]; ports.fetch.mockResolvedValueOnce(rows);
  expect(await football.fetchFootballAsClientMatchDtos(runtime)).toBe(rows); expect(ports.fetch).toHaveBeenCalledWith(football.FOOTBALL_OPTS, runtime); expect(ports.disk).not.toHaveBeenCalled();
});
it("baseball retains MLB/KBO/NPB configuration, series fallback and shared array identity", async () => {
  await mlb.fetchMlbAsClientMatchDtos(); const args = ports.fetch.mock.calls[0], options = args[0];
  expect(args).toHaveLength(1); expect(options).toEqual({ sportKey: ["mlb", "kbo", "npb"], gameCode: "mlb", leagueGameCodes: ["mlb", "kbo", "npb"], defaultSeriesIds: ["3", "10370", "11968"], idBase: 900000000, cacheKey: "mlb", logTag: "mlbGamma" }); expect(options.sportKey).toBe(options.leagueGameCodes);
});
it("basketball retains NBA configuration and series fallback", async () => {
  await nba.fetchNbaAsClientMatchDtos(); const options = ports.fetch.mock.calls[0][0];
  expect(options).toEqual({ sportKey: ["nba"], gameCode: "nba", leagueGameCodes: ["nba"], defaultSeriesIds: ["10345"], idBase: 940000000, cacheKey: "nba", logTag: "nbaGamma" }); expect(options.sportKey).toBe(options.leagueGameCodes);
});
it("tennis retains ATP/WTA singles configuration without a league override", async () => {
  await tennis.fetchTennisAsClientMatchDtos(); expect(ports.fetch.mock.calls[0]).toEqual([{ sportKey: ["atp", "wta"], gameCode: "tennis", defaultSeriesIds: ["10365", "10366"], idBase: 920000000, cacheKey: "tennis", logTag: "tennisGamma" }]);
});
it.each(["1", " true ", "ON", "Yes"])("collector-owned mode %s reads disk without calling Gamma", async flag => {
  vi.stubEnv("PM_FOOTBALL_COLLECTOR_OWNED", flag); const row = { StartTime: now, marker: {} }; ports.disk.mockReturnValueOnce({ rows: [row] });
  expect(await football.fetchFootballAsClientMatchDtos()).toEqual([row]); expect(ports.disk).toHaveBeenCalledWith("soccer6"); expect(ports.fetch).not.toHaveBeenCalled();
});
it.each(["", "0", "false", "enabled"])("collector-owned flag %s retains direct-fetch fallback", async flag => {
  vi.stubEnv("PM_FOOTBALL_COLLECTOR_OWNED", flag); await football.fetchFootballAsClientMatchDtos(); expect(ports.fetch).toHaveBeenCalledOnce(); expect(ports.disk).not.toHaveBeenCalled();
});
it("collector snapshots retain inclusive window boundaries, row references and invalid-time handling", () => {
  const rows = [{ StartTime: now - 4 * 3600000 }, { StartTime: now + 6 * 3600000 }, { StartTime: now - 4 * 3600000 - 1 }, { StartTime: now + 6 * 3600000 + 1 }, { StartTime: 0 }, null];
  ports.disk.mockReturnValueOnce({ rows }); const result = football.readPmFootballCollectorSnapshot(); expect(result).toEqual([rows[0], rows[1], rows[4], null]); expect(result[0]).toBe(rows[0]); expect(result).not.toBe(rows);
});
it("missing snapshots reject without attempting a hidden live fetch", async () => {
  vi.stubEnv("PM_FOOTBALL_COLLECTOR_OWNED", "true"); await expect(football.fetchFootballAsClientMatchDtos()).rejects.toThrow("PM football collector snapshot unavailable"); expect(ports.fetch).not.toHaveBeenCalled();
});
it("forceRefresh retains truthy wrapper behavior and passes raw values unchanged", async () => {
  vi.stubEnv("PM_FOOTBALL_COLLECTOR_OWNED", "true");
  for (const forceRefresh of [true, "false", 1]) { const runtime = { forceRefresh }; await football.fetchFootballAsClientMatchDtos(runtime); expect(ports.fetch).toHaveBeenLastCalledWith(football.FOOTBALL_OPTS, runtime); }
  expect(ports.disk).not.toHaveBeenCalled();
});
it("null runtime and throwing forceRefresh getter retain rejection before any port", async () => {
  await expect(football.fetchFootballAsClientMatchDtos(null)).rejects.toBeInstanceOf(TypeError);
  const error = Error("runtime getter"); await expect(football.fetchFootballAsClientMatchDtos({ get forceRefresh() { throw error; } })).rejects.toBe(error); expect(ports.fetch).not.toHaveBeenCalled(); expect(ports.disk).not.toHaveBeenCalled();
});
it("football options remain mutable while snapshot cache key and clear keys retain module-time behavior", async () => {
  football.FOOTBALL_OPTS.cacheKey = "changed"; await football.fetchFootballAsClientMatchDtos(); expect(ports.fetch.mock.calls[0][0].cacheKey).toBe("changed");
  ports.disk.mockReturnValueOnce({ rows: [] }); football.readPmFootballCollectorSnapshot(); expect(ports.disk).toHaveBeenCalledWith("soccer6"); football.clearFootballMatchCache(); expect(ports.clear.mock.calls).toEqual([["soccer6"], ["soccer"]]);
});
it("football budget retains numeric fallback and module-initialization timing", async () => {
  vi.stubEnv("FOOTBALL_GAMMA_LIVE_BUDGET_MS", "0"); vi.resetModules(); const zero = await import("./football_gamma_fetch.js"); expect(zero.FOOTBALL_OPTS.liveBudgetMs).toBe(12000);
  vi.stubEnv("FOOTBALL_GAMMA_LIVE_BUDGET_MS", "-1"); vi.resetModules(); const negative = await import("./football_gamma_fetch.js"); expect(negative.FOOTBALL_OPTS.liveBudgetMs).toBe(-1);
  vi.stubEnv("FOOTBALL_GAMMA_LIVE_BUDGET_MS", "7"); expect(negative.FOOTBALL_OPTS.liveBudgetMs).toBe(-1);
});
it("clear functions retain exact cache keys and football clear order", () => {
  football.clearFootballMatchCache(); mlb.clearMlbMatchCache(); nba.clearNbaMatchCache(); tennis.clearTennisMatchCache(); expect(ports.clear.mock.calls).toEqual([["soccer6"], ["soccer"], ["mlb"], ["nba"], ["tennis"]]); expect(ports.disk).not.toHaveBeenCalled();
});
it("a first football clear failure still prevents the second clear", () => {
  const error = Error("clear failed"); ports.clear.mockImplementationOnce(() => { throw error; }); expect(() => football.clearFootballMatchCache()).toThrow(error); expect(ports.clear).toHaveBeenCalledTimes(1);
});
it("shared fetch errors preserve identity for all four entry points", async () => {
  const error = Error("fetch failed"); ports.fetch.mockRejectedValue(error);
  for (const fetch of [football.fetchFootballAsClientMatchDtos, mlb.fetchMlbAsClientMatchDtos, nba.fetchNbaAsClientMatchDtos, tennis.fetchTennisAsClientMatchDtos]) await expect(fetch()).rejects.toBe(error);
});
