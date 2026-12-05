import { beforeEach, afterEach, expect, it, vi } from "vitest";
const ports = vi.hoisted(() => ({ matches: vi.fn(), reader: vi.fn(), factory: vi.fn(), now: 1_000_000 }));
vi.mock("@changmen/db", () => ({ fetchClientMatches: ports.matches }));
vi.mock("@changmen/db/value_signals.js", () => ({ createValueSignalDashboardReader: ports.factory }));
beforeEach(() => {
  vi.resetModules(); vi.resetAllMocks(); ports.now = 1_000_000;
  ports.matches.mockResolvedValue([]); ports.reader.mockResolvedValue({ dbAvailable: true, signals: [], stats: [], platformDist: [] });
  ports.factory.mockImplementation(() => ports.reader);
  vi.spyOn(Date, "now").mockImplementation(() => ports.now);
  for (const [key, value] of Object.entries({ VB_SHARP_PLATFORM: "PB", VB_SOFT_PLATFORMS: "OB,IM", VB_MIN_EDGE: "0.03", VB_KELLY_MULTIPLIER: "0.25", VB_MIN_ODDS: "1.4", VB_MAX_ODDS: "5", TELEGRAM_BOT_TOKEN: "synthetic-token" })) vi.stubEnv(key, value);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const dashboard = async () => (await import("./value_bet_service.js")).getValueBetDashboard();
const message = async body => (await import("./telegram_send.js")).handleSendMessage(body);
const match = sources => ({ title: "A vs B", game: "cs2", bets: [{ Name: "Winner", Map: 0, Sources: sources }] });

it("creates the signal reader before starting match loading and preserves signal result references", async () => {
  const order = [], signals = [], stats = {}, platformDist = [];
  ports.factory.mockImplementation(() => { order.push("factory"); return async () => { order.push("signals"); return { dbAvailable: false, signals, stats, platformDist }; }; });
  ports.matches.mockImplementation(async () => { order.push("matches"); return []; });
  const result = await dashboard(); expect(order).toEqual(["factory", "matches", "signals"]);
  expect(result.signals).toBe(signals); expect(result.stats).toBe(stats); expect(result.platformDist).toBe(platformDist);
});
it("does not read signals when diagnostics throw after a successful match read", async () => {
  ports.matches.mockResolvedValue([null]); await expect(dashboard()).rejects.toBeInstanceOf(TypeError);
  expect(ports.reader).not.toHaveBeenCalled();
});
it("signal failure preserves the successfully loaded match cache for the next request", async () => {
  const error = Error("signal failure"); ports.reader.mockRejectedValueOnce(error);
  await expect(dashboard()).rejects.toBe(error); await dashboard(); expect(ports.matches).toHaveBeenCalledTimes(1);
});
it("match failure retains the previous expired cache and retries rather than refreshing its timestamp", async () => {
  await dashboard(); ports.now += 8000; const error = Error("snapshot failure");
  ports.matches.mockRejectedValueOnce(error); await expect(dashboard()).rejects.toBe(error);
  await dashboard(); expect(ports.matches).toHaveBeenCalledTimes(3);
});
it("captures cache age before awaiting the match read and refreshes exactly at eight seconds", async () => {
  ports.matches.mockImplementationOnce(async () => { ports.now += 7999; return []; });
  await dashboard(); await dashboard(); expect(ports.matches).toHaveBeenCalledTimes(1);
  ports.now++; await dashboard(); expect(ports.matches).toHaveBeenCalledTimes(2);
});
it("does not coalesce concurrent cold reads and still queries signals once per request", async () => {
  const resolvers = []; ports.matches.mockImplementation(() => new Promise(resolve => resolvers.push(resolve)));
  const get = (await import("./value_bet_service.js")).getValueBetDashboard;
  const first = get(), second = get(); expect(resolvers).toHaveLength(2);
  resolvers[0]([]); resolvers[1]([]); await Promise.all([first, second]); expect(ports.reader).toHaveBeenCalledTimes(2);
});
it("reads environment configuration at module initialization and preserves duplicate soft platforms", async () => {
  vi.stubEnv("VB_SOFT_PLATFORMS", " OB,OB, ,IM "); vi.stubEnv("VB_MIN_EDGE", "invalid");
  const get = (await import("./value_bet_service.js")).getValueBetDashboard; vi.stubEnv("VB_SOFT_PLATFORMS", "RAY");
  const result = await get(); expect(result.diagnostics.config.softPlatforms).toEqual(["OB", "OB", "IM"]);
  expect(result.diagnostics.config.minEdge).toBeNaN();
});
it("retains raw numeric-string sharp odds and existing arithmetic conversion", async () => {
  ports.matches.mockResolvedValue([match({ PB: { HomeOdds: "1.9", AwayOdds: "1.9" }, OB: { HomeOdds: "2.2", AwayOdds: "1.8" } })]);
  const result = await dashboard(); expect(result.diagnostics.topEdges[0]).toMatchObject({ edge: .1, sharpHome: "1.9", sharpAway: "1.9", softOdds: 2.2 });
});
it("keeps case-sensitive Locked filtering and counts platform coverage before sharp validation", async () => {
  ports.matches.mockResolvedValue([match({ OB: { HomeOdds: 2 } }), match({ PB: { HomeOdds: 1.9, AwayOdds: 1.9 }, OB: { HomeOdds: 2.2, AwayOdds: 2.2, Status: "Locked" }, IM: { HomeOdds: 2.2, AwayOdds: 2.2, Status: "locked" } })]);
  const d = (await dashboard()).diagnostics; expect(d.totalBets).toBe(2); expect(d.betsWithSharp).toBe(1);
  expect(d.topEdges.map(row => row.platform)).toEqual(["IM", "IM"]); expect(d.platformCoverage[0]).toEqual({ platform: "OB", count: 2, pct: 100 });
});
it("retains lowercase container aliases and upper-field precedence", async () => {
  ports.matches.mockResolvedValue([{ bets: { bets: [{ name: "lower", map: 2, sources: { PB: { HomeOdds: 1.9, AwayOdds: 1.9 }, OB: { HomeOdds: 2.2, AwayOdds: 1.8 } } }] } }]);
  expect((await dashboard()).diagnostics.topEdges[0]).toMatchObject({ betName: "lower", map: 2 });
});
it("retains empty-object bets in totals and zero-overround sharp bets outside edge rows", async () => {
  ports.matches.mockResolvedValue([{ bets: [{ Sources: {} }, { Sources: { PB: { HomeOdds: 2, AwayOdds: 2 } } }] }]);
  expect((await dashboard()).diagnostics).toMatchObject({ totalBets: 2, betsWithSharp: 1, topEdges: [] });
});
it("keeps descending edge ranking, stable side order and the fifteen-row cap", async () => {
  ports.matches.mockResolvedValue([{ bets: Array.from({ length: 10 }, (_, i) => ({ Name: String(i), Sources: { PB: { HomeOdds: 1.9, AwayOdds: 1.9 }, OB: { HomeOdds: 2.2, AwayOdds: 2.2 } } })) }]);
  const rows = (await dashboard()).diagnostics.topEdges; expect(rows).toHaveLength(15);
  expect(rows.slice(0, 3).map(row => [row.betName, row.side])).toEqual([["0", "Home"], ["0", "Away"], ["1", "Home"]]);
});
it("token validation happens before body access and never invokes fetch", async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "  "); expect((await message(null)).ok).toBe(false); expect(fetch).not.toHaveBeenCalled();
});
it("configured-token null bodies retain the original rejection before the network catch", async () => {
  await expect(message(null)).rejects.toBeInstanceOf(TypeError); expect(fetch).not.toHaveBeenCalled();
});
it("chat/text aliases and parse mode preserve trimming and original text whitespace", async () => {
  expect(await message({ chat_id: null, chatId: " -123 ", text: "  text\n", parse_mode: null, parseMode: " HTML " })).toEqual({ ok: true });
  expect(fetch).toHaveBeenCalledWith("https://api.telegram.org/botsynthetic-token/sendMessage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: "-123", text: "  text\n", parse_mode: "HTML" }) });
});
it("empty primary chat ID does not fall back to the camel-case alias", async () => {
  expect(await message({ chat_id: "", chatId: "1", text: "x" })).toEqual({ ok: false, msg: "缺少 chat_id" }); expect(fetch).not.toHaveBeenCalled();
});
it("accepts the exact UTF-16 text limit and rejects one additional code unit", async () => {
  expect((await message({ chat_id: "1", text: "😀".repeat(2048) })).ok).toBe(true);
  expect((await message({ chat_id: "1", text: "😀".repeat(2048) + "x" })).msg).toBe("text 超过 4096 字符"); expect(fetch).toHaveBeenCalledTimes(1);
});
it("blank parse mode is omitted and numeric chat zero remains valid", async () => {
  await message({ chat_id: 0, text: "x", parse_mode: " " }); expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ chat_id: "0", text: "x" });
});
it("requires a strict true Telegram ok field and preserves description precedence", async () => {
  fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ok: 1, description: { raw: true }, error_code: 400 }) });
  expect(await message({ chat_id: "1", text: "x" })).toEqual({ ok: false, msg: "[object Object]" });
});
it("preserves Telegram error-code and HTTP-status fallbacks", async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error_code: 429 }) }).mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
  expect((await message({ chat_id: "1", text: "x" })).msg).toBe("Telegram error 429"); expect((await message({ chat_id: "1", text: "x" })).msg).toBe("HTTP 503");
});
it("JSON parse rejection retains the HTTP fallback while JSON null retains the existing caught error", async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 502, json: async () => { throw Error("json"); } }).mockResolvedValueOnce({ ok: true, status: 200, json: async () => null });
  expect((await message({ chat_id: "1", text: "x" })).msg).toBe("HTTP 502"); expect((await message({ chat_id: "1", text: "x" })).msg).toMatch(/null/);
});
it("fetch rejection preserves Error/raw-string messages and the empty-message fallback", async () => {
  fetch.mockRejectedValueOnce(Error("network")).mockRejectedValueOnce("raw").mockRejectedValueOnce(Error(""));
  expect((await message({ chat_id: "1", text: "x" })).msg).toBe("network"); expect((await message({ chat_id: "1", text: "x" })).msg).toBe("raw"); expect((await message({ chat_id: "1", text: "x" })).msg).toBe("Telegram 请求失败");
});
it("body getter errors retain their rejection outside the network catch", async () => {
  const error = Error("body getter"); await expect(message({ get chat_id() { throw error; } })).rejects.toBe(error); expect(fetch).not.toHaveBeenCalled();
});
