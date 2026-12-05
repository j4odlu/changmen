import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ fresh: vi.fn(), disk: vi.fn(), write: vi.fn(), fetch: vi.fn(), now: 1800000000000 }));
vi.mock("./sport_list_cache.js", () => ({ readFreshSportListCache: (...args) => h.fresh(...args), readSportListCache: (...args) => h.disk(...args), writeSportListCache: (...args) => h.write(...args) }));
const response = data => ({ ok: true, status: 200, json: async () => data });
const market = (extra = {}) => ({ version: "v1", sportsMarketType: "moneyline", outcomes: '["Home","Away"]', outcomePrices: '["0.5","0.25"]', clobTokenIds: '["11","22"]', ...extra });
const event = (extra = {}) => ({ id: "one", title: "Home vs Away", startTime: h.now + 3600000, markets: [market()], ...extra });
const options = (extra = {}) => ({ sportKey: "mlb", gameCode: "mlb", tagIds: ["tag"], cacheKey: "case", ...extra });
const load = () => import("./sport_gamma_fetch.js");
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const urls = path => h.fetch.mock.calls.filter(([url]) => String(url).includes(path)).map(([url]) => new URL(String(url)));
beforeEach(() => {
  vi.resetModules(); vi.resetAllMocks(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  h.now = 1800000000000; vi.spyOn(Date, "now").mockImplementation(() => h.now); vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("POLYMARKET_GAMMA_BASE", "https://gamma.invalid"); vi.stubEnv("POLYMARKET_CLOB_BASE", "https://clob.invalid");
  h.fresh.mockReturnValue(null); h.disk.mockReturnValue(null);
  h.fetch.mockImplementation(async url => String(url).includes("/prices") ? response({}) : String(url).includes("/sports") ? response([{ sport: "mlb", series: "series" }]) : response([event()]));
  vi.stubGlobal("fetch", h.fetch);
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Gamma engine published behavior", () => {
  it("reuses memory rows by reference until the exact thirty-second boundary", async () => {
    const api = await load(), first = await api.fetchSportAsClientMatchDtos(options());
    const cached = await api.fetchSportAsClientMatchDtos(options()); expect(cached).not.toBe(first); expect(cached[0]).toBe(first[0]); expect(h.fetch).toHaveBeenCalledTimes(2);
    h.now += 30000; await api.fetchSportAsClientMatchDtos(options()); expect(h.fetch).toHaveBeenCalledTimes(4);
  });
  it("serves fresh disk snapshots without fetching and preserves raw row references", async () => {
    const row = { raw: true }, snapshot = { at: h.now, rows: [row, null], cacheKey: "case" }; h.fresh.mockReturnValue(snapshot);
    const api = await load(); expect(await api.fetchSportAsClientMatchDtos(options())).toEqual([row, null]); expect((await api.fetchSportAsClientMatchDtos(options()))[0]).toBe(row); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("treats only boolean true as force refresh", async () => {
    h.fresh.mockReturnValue({ at: h.now, rows: [{ raw: true }] }); const api = await load();
    for (const value of ["true", "false", 1, false, undefined]) await api.fetchSportAsClientMatchDtos(options(), { forceRefresh: value });
    expect(h.fetch).not.toHaveBeenCalled(); await api.fetchSportAsClientMatchDtos(options(), { forceRefresh: true }); expect(h.fetch).toHaveBeenCalledTimes(2);
  });
  it("returns stale rows immediately while the live refresh remains pending", async () => {
    const pending = deferred(), row = { Title: "stale" }; h.disk.mockReturnValue({ at: h.now - 60000, rows: [row] }); h.fetch.mockReturnValue(pending.promise);
    const api = await load(); expect((await api.fetchSportAsClientMatchDtos(options()))[0]).toBe(row); expect(h.write).not.toHaveBeenCalled();
    pending.resolve(response([])); await flush(); expect(h.write).toHaveBeenCalledWith("case", [], h.now);
  });
  it("retains stale failure fallback and background warning behavior", async () => {
    const pending = deferred(), failure = new Error("offline"), row = { raw: true }; h.disk.mockReturnValue({ at: h.now - 60000, rows: [row] }); h.fetch.mockReturnValue(pending.promise);
    const api = await load(); expect((await api.fetchSportAsClientMatchDtos(options()))[0]).toBe(row); pending.reject(failure); await flush();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("serving stale disk cache"), "offline");
  });
  it("rechecks disk after a cold live failure", async () => {
    const row = { raw: true }; h.disk.mockReturnValueOnce(null).mockReturnValue({ at: h.now, rows: [row] }); h.fetch.mockRejectedValue(new Error("offline"));
    expect((await (await load()).fetchSportAsClientMatchDtos(options()))[0]).toBe(row);
  });
  it("force refresh bypasses both cache returns and propagates the original failure", async () => {
    const failure = new Error("forced"), row = { raw: true }; h.fresh.mockReturnValue({ rows: [row] }); h.disk.mockReturnValue({ rows: [row] }); h.fetch.mockRejectedValue(failure);
    await expect((await load()).fetchSportAsClientMatchDtos(options(), { forceRefresh: true })).rejects.toBe(failure); expect(h.fresh).not.toHaveBeenCalled();
  });
  it("keeps the memory result when disk writes fail", async () => {
    h.write.mockImplementation(() => { throw new Error("disk" ); }); const api = await load(); const first = await api.fetchSportAsClientMatchDtos(options());
    expect((await api.fetchSportAsClientMatchDtos(options()))[0]).toBe(first[0]); expect(h.fetch).toHaveBeenCalledTimes(2); expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("disk write skipped"), "disk");
  });
  it("shares one in-flight fetch and retains its returned array identity", async () => {
    const pending = deferred(); h.fetch.mockReturnValueOnce(pending.promise); const api = await load();
    const first = api.fetchSportAsClientMatchDtos(options()), second = api.fetchSportAsClientMatchDtos(options()); expect(h.fetch).toHaveBeenCalledTimes(1);
    pending.resolve(response([event()])); expect(await second).toBe(await first); expect(h.fetch).toHaveBeenCalledTimes(2);
  });
  it("does not let an old finally callback remove a replacement in-flight request", async () => {
    const a = deferred(), b = deferred(); h.fetch.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise); const api = await load();
    const old = api.fetchSportAsClientMatchDtos(options()); api.clearSportGammaCache("case"); const replacement = api.fetchSportAsClientMatchDtos(options());
    a.resolve(response([])); await old; const joined = api.fetchSportAsClientMatchDtos(options(), { forceRefresh: true }); expect(h.fetch).toHaveBeenCalledTimes(2);
    b.resolve(response([])); expect(await joined).toBe(await replacement);
  });
  it("uses case-folded sports series and deduplicates series IDs", async () => {
    h.fetch.mockImplementation(async url => String(url).includes("/sports") ? response([{ sport: "MLB", series: "s1" }, { sport: "mlb", series: "s1" }, { sport: "kbo", series: "s2" }]) : response([]));
    await (await load()).fetchSportAsClientMatchDtos(options({ sportKey: ["MLB", "kbo"], tagIds: [] })); expect(urls("/events")[0].searchParams.getAll("series_id")).toEqual(["s1", "s2"]);
  });
  it("keeps fallback series on sports lookup failure and rejects when none exist", async () => {
    h.fetch.mockImplementation(async url => { if (String(url).includes("/sports")) throw new Error("sports"); return response([]); }); const api = await load();
    await api.fetchSportAsClientMatchDtos(options({ tagIds: [], defaultSeriesIds: ["fallback"] })); expect(urls("/events")[0].searchParams.getAll("series_id")).toEqual(["fallback"]);
    await expect(api.fetchSportAsClientMatchDtos(options({ tagIds: [], cacheKey: "other" }))).rejects.toThrow("无可用 Gamma series");
  });
  it("tag-based fetching skips sports lookup and all series filters", async () => {
    await (await load()).fetchSportAsClientMatchDtos(options({ tagIds: ["100350", "tag"], defaultSeriesIds: ["unused"] })); expect(urls("/sports")).toHaveLength(0);
    expect(urls("/events")[0].searchParams.getAll("tag_id")).toEqual(["100350", "tag"]); expect(urls("/events")[0].searchParams.has("series_id")).toBe(false);
  });
  it("caps keyset pagination at eight pages and deduplicates raw IDs", async () => {
    h.fetch.mockImplementation(async url => String(url).includes("/prices") ? response({}) : response({ data: [event()], next_cursor: "again" }));
    expect(await (await load()).fetchSportAsClientMatchDtos(options())).toHaveLength(1); expect(urls("/events")).toHaveLength(8);
    expect(urls("/events")[1].searchParams.get("after_cursor")).toBe("again"); expect(urls("/events")[0].searchParams.get("limit")).toBe("200");
  });
  it("fetches upcoming before past and skips the past range when pastMs is zero", async () => {
    const api = await load(); await api.fetchSportAsClientMatchDtos(options({ preferUpcoming: true, pastMs: 1000, futureMs: 2000 }));
    expect(urls("/events").map(u => [Date.parse(u.searchParams.get("start_time_min")), Date.parse(u.searchParams.get("start_time_max"))])).toEqual([[h.now, h.now + 2000], [h.now - 1000, h.now]]);
    h.fetch.mockClear(); await api.fetchSportAsClientMatchDtos(options({ cacheKey: "zero", preferUpcoming: true, pastMs: 0 })); expect(urls("/events")).toHaveLength(1);
  });
  it("returns partial events when a later page is aborted", async () => {
    h.fetch.mockImplementation(async (url, init) => {
      if (String(url).includes("/prices")) return response({});
      if (!new URL(String(url)).searchParams.has("after_cursor")) return response({ data: [event()], next_cursor: "next" });
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
    });
    const pending = (await load()).fetchSportAsClientMatchDtos(options({ liveBudgetMs: 25 })); await flush(); await vi.advanceTimersByTimeAsync(25);
    expect(await pending).toHaveLength(1); expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("partial rows"), "aborted");
  });
  it("rejects a cold abort without partial rows", async () => {
    h.fetch.mockImplementation((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("cold abort")), { once: true })));
    const pending = (await load()).fetchSportAsClientMatchDtos(options({ liveBudgetMs: 25 })); const assertion = expect(pending).rejects.toThrow("cold abort"); await vi.advanceTimersByTimeAsync(25); await assertion;
  });
  it("requests unique SELL-side tokens with a four-hundred-token cap", async () => {
    const events = Array.from({ length: 201 }, (_, i) => event({ id: String(i), title: `Home${i} vs Away${i}`, markets: [market({ clobTokenIds: JSON.stringify([String(i * 2 + 1), String(i * 2 + 2)]) })] }));
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : events)); await (await load()).fetchSportAsClientMatchDtos(options());
    const init = h.fetch.mock.calls.find(([url]) => String(url).includes("/prices"))[1], body = JSON.parse(init.body); expect(body).toHaveLength(400); expect(body.every(row => row.side === "SELL")).toBe(true); expect(body[0].token_id).toBe("1");
  });
  it("uses valid live SELL prices and falls back to outcome prices for missing/invalid sides", async () => {
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? { 11: { SELL: "0.4" }, 22: { SELL: 1 } } : [event()]));
    const rows = await (await load()).fetchSportAsClientMatchDtos(options()); expect(rows[0].Bets[0].Sources.Polymarket).toMatchObject({ HomeOdds: 2.5, AwayOdds: 4 });
  });
  it("falls back to outcome prices after price fetch failures", async () => {
    h.fetch.mockImplementation(async url => { if (String(url).includes("/prices")) throw new Error("price"); return response([event()]); });
    const rows = await (await load()).fetchSportAsClientMatchDtos(options()); expect(rows[0].Bets[0].Sources.Polymarket).toMatchObject({ HomeOdds: 2, AwayOdds: 4 });
  });
  it("retains price JSON failure propagation outside the price-fetch catch", async () => {
    const failure = new Error("price json"); h.fetch.mockImplementation(async url => String(url).includes("/prices") ? { ok: true, json: async () => { throw failure; } } : response([event()]));
    await expect((await load()).fetchSportAsClientMatchDtos(options())).rejects.toBe(failure);
  });
  it("selects version-specific official assets and rejects missing/invalid versions", async () => {
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : [event({ markets: [market({ version: undefined }), market({ version: "v2", positionIds: ["31", "32"] }), market({ version: "v2", positionIds: '["41","42"]' })] })]));
    const rows = await (await load()).fetchSportAsClientMatchDtos(options()); expect(rows[0].Bets[0].Sources.Polymarket).toMatchObject({ HomeID: "31", AwayID: "32" });
  });
  it("filters only the original closed/inactive/accepting flags", async () => {
    const blocked = [{ active: false }, { closed: "false" }, { accepting_orders: false }, { acceptingOrders: false }];
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : [event({ markets: [...blocked.map(flags => market(flags)), market({ active: 0, acceptingOrders: 0, conditionId: "kept" })] })]));
    expect((await (await load()).fetchSportAsClientMatchDtos(options()))[0].Bets[0].Sources.Polymarket.BetID).toBe("kept");
  });
  it("groups siblings, retains all unique lines and flips away-relative spreads", async () => {
    const spread = market({ sportsMarketType: "spreads", line: -1.5, outcomes: '["Away","Home"]', conditionId: "spread" });
    const total = market({ sportsMarketType: "totals", line: 2.5, outcomes: '["Under","Over"]', conditionId: "total" });
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : [event(), event({ id: "sibling", title: "Home vs Away - More Markets", markets: [spread, { ...spread }, total] }), event({ id: "orphan", title: "Orphan vs Other - More Markets", markets: [spread] })]));
    const rows = await (await load()).fetchSportAsClientMatchDtos(options({ lineMarkets: true })); expect(rows).toHaveLength(1);
    expect(rows[0].Bets.map(b => [b.MarketCode, b.Line])).toEqual([["moneyline", null], ["spreads", 1.5], ["totals", 2.5]]);
    expect(rows[0].Bets[1].Sources.Polymarket.HomeID).toBe("22"); expect(rows[0].Bets[2].Sources.Polymarket.HomeID).toBe("22");
  });
  it("keeps league alias precedence and native league display titles", async () => {
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : [event({ sport: { sport: "col" }, seriesSlug: "epl", series: [{ title: "Native League", ticker: "epl" }] })]));
    const rows = await (await load()).fetchSportAsClientMatchDtos(options({ gameCode: "unknown_fb", leagueGameCodes: ["epl", "uecl"], leagueAliases: { col: "uecl" } })); expect(rows[0]).toMatchObject({ Game: "uecl", League: "Native League" });
  });
  it("retains title exclusions, at-sign home orientation and timestamp unit conversion", async () => {
    h.fetch.mockImplementation(async url => response(String(url).includes("/prices") ? {} : [event({ id: "half", title: "Home vs Away halftime" }), event({ id: "at", title: "MLB: Away @ Home", startTime: (h.now + 1000) / 1000 }), event({ id: "fallback", title: "Unknown", startTime: "bad" })]));
    const rows = await (await load()).fetchSportAsClientMatchDtos(options()); expect(rows.map(r => r.Title)).toEqual(["Unknown", "MLB: Away @ Home"]);
    expect(rows[1].Bets[0]).toMatchObject({ HomeName: "Home", AwayName: "Away" }); expect(rows[1].StartTime).toBe(h.now + 1000);
  });
  it("crops snapshots at inclusive boundaries and retains invalid timestamps", async () => {
    const rows = [null, { StartTime: "bad" }, { StartTime: h.now - 10 }, { StartTime: h.now + 20 }, { StartTime: h.now + 21 }]; h.fresh.mockReturnValue({ at: h.now, rows });
    const result = await (await load()).fetchSportAsClientMatchDtos(options({ pastMs: 10, futureMs: 20 })); expect(result).toEqual(rows.slice(0, 4)); expect(result[2]).toBe(rows[2]);
  });
  it("keeps malformed option and event failures instead of adding new guards", async () => {
    const api = await load(); await expect(api.fetchSportAsClientMatchDtos(null)).rejects.toBeInstanceOf(TypeError);
    h.fetch.mockResolvedValue(response([{ title: "bad", markets: {} }])); await expect(api.fetchSportAsClientMatchDtos(options())).rejects.toBeInstanceOf(TypeError);
  });
});
