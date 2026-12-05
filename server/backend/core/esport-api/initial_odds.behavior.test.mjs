import { expect, it, vi } from "vitest";
const ports = vi.hoisted(() => ({ prices: vi.fn() }));
vi.mock("@changmen/db", () => ({ fetchPmPrematchPrices: ports.prices }));
import { createDefaultOddsApi } from "./default_odds.js";
import { attachPmPrematchPrices } from "./pm_prematch.js";
function fixture(initial = {}) {
  let store = initial;
  const read = vi.fn(() => store), write = vi.fn((_name, value) => { store = value; });
  return { initial, read, write, api: createDefaultOddsApi(read, write) };
}
const match = (bets, extra = {}) => ({ ID: 1, Bets: bets, ...extra });
const bet = (extra = {}) => ({ ID: 7, Map: 0, Sources: { OB: { HomeOdds: 1.9, AwayOdds: 2.1 } }, ...extra });

it("records the maximum odds from initial fields and sources while retaining stored truthy values", () => {
  const f = fixture({ "7:Home": "1.5", "8:Home": 0 });
  const result = f.api.recordFromMatchList([match([bet({ InitialAwayOdds: 3 }), bet({ ID: 8 })])]);
  expect(result).toBe(f.initial); expect(result).toEqual({ "7:Home": "1.5", "7:Away": 3, "8:Home": 1.9, "8:Away": 2.1 });
  expect(f.write).toHaveBeenCalledOnce(); expect(f.write.mock.calls[0][1]).toBe(f.initial);
});
it("does not persist an unchanged record pass or overwrite first-seen odds with later maxima", () => {
  const f = fixture(); f.api.recordFromMatchList([match([bet()])]); f.write.mockClear();
  f.api.recordFromMatchList([match([bet({ InitialHomeOdds: 9, InitialAwayOdds: 9 })])]);
  expect(f.initial).toEqual({ "7:Home": 1.9, "7:Away": 2.1 }); expect(f.write).not.toHaveBeenCalled();
});
it("retains the last duplicate bet snapshot within a match and the first persisted match snapshot", () => {
  const f = fixture(); f.api.recordFromMatchList([match([bet(), bet({ InitialHomeOdds: 5 })]), match([bet({ InitialHomeOdds: 9 })])]);
  expect(f.initial["7:Home"]).toBe(5);
});
it("invalid bet IDs and nonpositive source odds do not create cache entries", () => {
  const f = fixture(); f.api.recordFromMatchList([match([bet({ ID: 0 }), bet({ ID: "bad" }), bet({ Sources: { OB: { HomeOdds: -1, AwayOdds: 0 } } })])]);
  expect(f.initial).toEqual({}); expect(f.write).not.toHaveBeenCalled();
});
it("selects the debounced writer when callable and keeps the fallback writer untouched", () => {
  const read = vi.fn(() => ({})), write = vi.fn(), debounced = vi.fn();
  createDefaultOddsApi(read, write, { writeDebounced: debounced }).recordFromMatchList([match([bet()])]);
  expect(debounced).toHaveBeenCalledOnce(); expect(write).not.toHaveBeenCalled();
});
it("raw arrays remain the same cache object and non-object reads retain the empty fallback", () => {
  const array = []; expect(fixture(array).api.readStore()).toBe(array);
  for (const raw of [null, false, 0, "raw"]) expect(fixture(raw).api.readStore()).toEqual({});
});
it("empty requested match IDs do not read, build, fetch or write", async () => {
  const f = fixture(), build = vi.fn(), fetch = vi.fn();
  expect(await f.api.getMatchDefaultOdds([0, "bad"], build, fetch)).toEqual({});
  expect(f.read).not.toHaveBeenCalled(); expect(build).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
});
it("keeps the two builds and clears stale odds using the first build before recording the second", async () => {
  const f = fixture({ "99:Home": 4, "7:Home": 1.5 }), trace = [];
  const build = vi.fn().mockImplementationOnce(async () => { trace.push("first"); return [match([bet()])]; }).mockImplementationOnce(async () => { trace.push("second"); return [match([bet()])]; });
  const fetch = vi.fn(async () => { trace.push("platform"); return {}; });
  const result = await f.api.getMatchDefaultOdds([1], build, fetch);
  expect(trace).toEqual(["first", "second", "platform"]); expect(result["7:Home"]).toBe(1.5); expect(f.initial).not.toHaveProperty("99:Home");
});
it("records all matches while returning only requested matches", async () => {
  const f = fixture(), list = [match([bet()]), match([bet({ ID: 8 })], { ID: 2 })];
  const result = await f.api.getMatchDefaultOdds([1], async () => list);
  expect(result).not.toHaveProperty("8:Home"); expect(f.initial["8:Home"]).toBe(1.9);
});
it("Map=0 backfill ignores other maps and retains source match mapping aliases", async () => {
  const f = fixture(), list = [match([bet({ Sources: {} })], { matchs: { OB: "one" } })];
  const result = await f.api.getMatchDefaultOdds([1], async () => list, async () => ({ "OB:one": { bets: [{ Map: 1, HomeOdds: 9, AwayOdds: 9 }, { Map: 0, HomeOdds: 2.2, AwayOdds: 1.8 }] } }));
  expect(result).toEqual({ "7:Home": 2.2, "7:Away": 1.8 }); expect(f.initial).toEqual(result);
});
it("batch queries prefer the store backfilled from platform odds when each read returns a fresh object", async () => {
  const writes = [], api = createDefaultOddsApi(() => ({}), (_name, value) => writes.push({ ...value }));
  const list = [match([bet()], { Matchs: { OB: "one" } })];
  const result = await api.getMatchDefaultOdds([1], async () => list, async () => ({ "OB:one": { bets: [{ Map: 0, HomeOdds: 9, AwayOdds: 8 }] } }));
  expect(result["7:Home"]).toBe(9); expect(writes.at(-1)["7:Home"]).toBe(9);
});
it("platform snapshot rejection is swallowed while match builder failure retains its error", async () => {
  const f = fixture(), error = Error("build failed"), list = [match([bet()])];
  expect((await f.api.getMatchDefaultOdds([1], async () => list, async () => { throw error; }))["7:Home"]).toBe(1.9);
  await expect(f.api.getMatchDefaultOdds([1], async () => { throw error; })).rejects.toBe(error);
});
it("single cached odds retain their raw string value and avoid all loaders", async () => {
  const f = fixture({ "7:Home": "1.91" }), build = vi.fn(), fetch = vi.fn();
  expect(await f.api.getDefaultOddsSingle(7, "Home", build, fetch)).toBe("1.91"); expect(build).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
});
it("single merged odds return without writing a new cache snapshot", async () => {
  const f = fixture(); expect(await f.api.getDefaultOddsSingle(7, "Home", async () => [match([bet()])])).toBe(1.9);
  expect(f.write).not.toHaveBeenCalled(); expect(f.initial).toEqual({});
});
it("single platform fallback persists both sides while returning the requested one", async () => {
  const f = fixture(); const result = await f.api.getDefaultOddsSingle(7, "Away", async () => [match([bet({ Sources: {} })], { Matchs: { OB: "one" } })], async () => ({ "OB:one": { bets: [{ HomeOdds: 2, AwayOdds: 3 }] } }));
  expect(result).toBe(3); expect(f.initial).toEqual({ "7:Home": 2, "7:Away": 3 });
});
it("single lookup stops at the first matching bet even if a later duplicate has odds", async () => {
  const f = fixture(); expect(await f.api.getDefaultOddsSingle(7, "Home", async () => [match([bet({ Sources: {}, Map: 1 }), bet()])])).toBe(0);
});
it("cache writer errors retain the already-mutated input store and propagate unchanged", () => {
  const store = {}, error = Error("write failed"), api = createDefaultOddsApi(() => store, () => { throw error; });
  expect(() => api.recordFromMatchList([match([bet()])])).toThrow(error); expect(store["7:Home"]).toBe(1.9);
});
it("PM tokens deduplicate within each match while preserving duplicates across the batch", async () => {
  const rows = [{ Bets: [{ Sources: { Polymarket: { HomeID: "a", AwayID: "a" } } }] }, { Bets: [{ Sources: { Polymarket: { HomeID: "a", AwayID: "b" } } }] }];
  const load = vi.fn(async () => ({})); await attachPmPrematchPrices(rows, load); expect(load).toHaveBeenCalledWith(["a", "a", "b"]);
});
it("PM projection retains row/nested identity rules and replaces an existing PmPrematch field", async () => {
  const bets = [{ Sources: { Polymarket: { HomeID: "a" } } }], saved = { price: .5 }, original = { marker: {}, Bets: bets, PmPrematch: { old: true } };
  const [result] = await attachPmPrematchPrices([original], async () => ({ a: saved }));
  expect(result).not.toBe(original); expect(result.Bets).toBe(bets); expect(result.marker).toBe(original.marker); expect(result.PmPrematch.a).toBe(saved); expect(original.PmPrematch).toEqual({ old: true });
});
it("PM source IDs retain truthy conversion and snapshots retain truthy selection", async () => {
  const load = vi.fn(async () => ({ a: 0, b: false, c: "raw" }));
  const [result] = await attachPmPrematchPrices([{ Bets: [{ Sources: { Polymarket: { HomeID: 0, AwayID: false } } }, { Sources: { Polymarket: { HomeID: "a", AwayID: "b" } } }, { Sources: { Polymarket: { HomeID: "c" } } }] }], load);
  expect(load).toHaveBeenCalledWith(["a", "b", "c"]); expect(result.PmPrematch).toEqual({ c: "raw" });
});
it("empty PM match lists still call the default loader once with an empty batch", async () => {
  ports.prices.mockResolvedValueOnce({}); expect(await attachPmPrematchPrices([])).toEqual([]); expect(ports.prices).toHaveBeenLastCalledWith([]);
});
it("PM load errors and malformed snapshots retain their original rejection behavior", async () => {
  const rows = [{ Bets: [{ Sources: { Polymarket: { HomeID: "a" } } }] }], error = Error("load failed");
  await expect(attachPmPrematchPrices(rows, async () => { throw error; })).rejects.toBe(error);
  await expect(attachPmPrematchPrices(rows, async () => null)).rejects.toBeInstanceOf(TypeError);
});
