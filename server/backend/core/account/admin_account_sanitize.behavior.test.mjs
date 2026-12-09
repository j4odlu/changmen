import { describe, expect, it } from "vitest";
import { sanitizeAccountForAdmin as project } from "./admin_account_sanitize.js";

const W = `0x${"ab".repeat(20)}`;
const token = JSON.stringify({ walletAddress: W, privateKey: "synthetic-fixture", junk: 1 });

describe("admin account projection legacy behavior", () => {
  it("projects the dedicated balance success time without falling back to updateTime or deletedAt", () => {
    expect(project({ balanceUpdatedAt: 1790000000000, updateTime: 1790000001000, deletedAt: 1790000002000 }).balanceUpdatedAt).toBe(1790000000000);
    for (const balanceUpdatedAt of [undefined, null, 0, -1, NaN, Infinity, "1790000000000"])
      expect(project({ balanceUpdatedAt, updateTime: 1790000001000, deletedAt: 1790000002000 })).not.toHaveProperty("balanceUpdatedAt");
  });
  it("rejects primitives while accepting arrays and other objects", () => {
    for (const input of [undefined, null, false, true, 0, 1, "row", Symbol("fixture"), () => {}]) expect(project(input)).toBeNull();
    for (const input of [[], {}, new Date(0)]) {
      const row = project(input);
      expect(row.accountId).toBe(0);
      expect(row.currency).toBe("CNY");
      expect(row.multiply).toBe(1);
      expect(row.maxBalanceOdds).toBe(2);
      expect(row.game).toEqual({});
    }
  });
  it("uses nullish aliases without replacing falsy lowercase values", () => {
    const row = project({ accountId: 0, AccountId: 9, provider: "", Provider: "Polymarket", balance: "", Balance: 9, pause: false, Pause: true, playerName: null, PlayerName: "alias" });
    expect(row).toMatchObject({ accountId: 0, platform: "", balance: 0, pause: false, playerName: "alias" });
    expect(project({ AccountId: "7", PlatformId: "9", Platform: "OB", PlayerName: "fixture", Balance: "12" })).toMatchObject({ accountId: 7, platformId: 9, platform: "OB", playerName: "fixture", balance: 12 });
  });
  it("preserves numeric fallbacks, negative values and infinities", () => {
    const row = project({ balance: "Infinity", credit: -2, maxBalanceOdds: "0", today: "not-number", accountId: "2.5", deletedAt: "Infinity" });
    expect(row).toMatchObject({ balance: Infinity, credit: -2, maxBalanceOdds: 2, today: 0, accountId: 2.5, deletedAt: Infinity });
    expect(project({ maxBalanceOdds: -1 }).maxBalanceOdds).toBe(-1);
    expect(project({ maxBalanceOdds: Infinity }).maxBalanceOdds).toBe(Infinity);
  });
  it("retains JavaScript truthiness for boolean fields", () => {
    for (const value of ["false", "0", [], {}, 1]) expect(project({ pause: value, active: value, noMarkup: value, lastOdds: value })).toMatchObject({ pause: true, active: true, noMarkup: true, lastOdds: true });
    for (const value of [false, 0, "", null, undefined]) expect(project({ pause: value, active: value })).toMatchObject({ pause: false, active: false });
  });
  it("keeps credentials only when the selected raw value is truthy", () => {
    const row = project({ token: "", Token: "upper", cookie: "cookie-fixture", referer: 0, Referer: "upper", userAgent: false });
    expect(row.token).toBeUndefined();
    expect(row.cookie).toBe("cookie-fixture");
    expect(row.hasCredentials).toBe(false);
    expect(row.referer).toBeUndefined();
    expect(row.userAgent).toBeUndefined();
    expect(project({ Cookie: "cookie-fixture" }).hasCredentials).toBe(true);
    expect(project({ token: 17 }).token).toBe("17");
  });
  it("preserves broad PM provider matching and the raw credential presence flag", () => {
    for (const provider of ["PM", " pm ", "Polymarket", "custom-Polymarket-venue"]) expect(project({ provider, token }).token).toBe(JSON.stringify({ walletAddress: W }));
    expect(project({ provider: "PM", token: "invalid-fixture" })).toMatchObject({ token: "", hasCredentials: true });
    for (const provider of ["PredictFun", "OB", "pm-extra"]) expect(project({ provider, token }).token).toBe(token);
    expect(project({ Type: "Polymarket", token, multiply: 7 })).toMatchObject({ platform: "Polymarket", token: JSON.stringify({ walletAddress: W }), currency: "CNY", multiply: 7 });
  });
  it("uses the original shared currency and multiply policies", () => {
    expect(project({ provider: "Polymarket", currency: "CNY", multiply: 7 })).toMatchObject({ currency: "USDT", multiply: 1 });
    expect(project({ provider: "PredictFun", multiply: 7 })).toMatchObject({ currency: "USDT", multiply: 7 });
    expect(project({ provider: "polymarket", currency: "CNY", multiply: 7 })).toMatchObject({ currency: "CNY", multiply: 1 });
    expect(project({ provider: "PB", Currency: "usdc", Multiply: "2.5" })).toMatchObject({ currency: "USDT", multiply: 2.5 });
    for (const multiply of [0, -1, Infinity, "bad"]) expect(project({ provider: "PB", multiply }).multiply).toBe(1);
  });
  it("preserves URL host parsing and the exact invalid-gateway truncation boundary", () => {
    expect(project({ gateway: "https://user:fixture@example.test:8443/path" })).toMatchObject({ gatewayHost: "example.test:8443" });
    expect(project({ gateway: "x".repeat(48) }).gatewayHost).toBe("x".repeat(48));
    expect(project({ gateway: "x".repeat(49) }).gatewayHost).toBe("x".repeat(45) + "…");
    expect(project({ gateway: "" })).toMatchObject({ gateway: undefined, gatewayHost: "" });
    expect(project({ gateway: "mailto:fixture@example.test" }).gatewayHost).toBe("");
  });
  it("maps only lowercase workTimes and rateConfig and preserves sparse holes", () => {
    const workTimes = [1, null, undefined, {}], rateConfig = [null, { minOdds: "1.2", maxOdds: "bad", rate: -2 }];
    const row = project({ workTimes, rateConfig, WorkTimes: ["ignored"] });
    expect(row.workTimes).toEqual(["1", "null", "undefined", "[object Object]"]);
    expect(row.rateConfig).toEqual([{ minOdds: 0, maxOdds: 0, rate: 0 }, { minOdds: 1.2, maxOdds: 0, rate: -2 }]);
    const sparse = new Array(2); sparse[1] = 4;
    const result = project({ workTimes: sparse, rateConfig: sparse });
    expect(0 in result.workTimes).toBe(false);
    expect(0 in result.rateConfig).toBe(false);
    expect(project({ WorkTimes: [1], RateConfig: [{}] })).toMatchObject({ workTimes: [], rateConfig: [] });
  });
  it("projects own enumerable game entries including array indices and unusual keys", () => {
    const game = Object.create({ inherited: { betCount: 9 } });
    Object.defineProperty(game, "__proto__", { value: { betCount: 3 }, enumerable: true });
    game.LOL = { betCount: "2", profit: -1, odds: [1, null] }; game.CS = null;
    const row = project({ game });
    expect(Object.keys(row.game)).toEqual(["__proto__", "LOL", "CS"]);
    expect(Object.hasOwn(row.game, "__proto__")).toBe(true);
    expect(row.game.LOL).toEqual({ betCount: 2, profit: -1, odds: ["1", "null"] });
    expect(row.game.CS).toEqual({ betCount: 0, profit: 0, odds: [] });
    expect(project({ game: [{ betCount: 7 }] }).game[0].betCount).toBe(7);
  });
  it("returns fresh projected containers without mutating source rows", () => {
    const raw = { provider: "OB", workTimes: [1], rateConfig: [{ rate: 2 }], game: { LOL: { odds: [3] } }, unknownField: "omit" };
    const before = structuredClone(raw), row = project(raw), again = project(raw);
    expect(raw).toEqual(before);
    expect(row).not.toBe(raw);
    expect(row).not.toBe(again);
    expect(row.workTimes).not.toBe(raw.workTimes);
    expect(row.rateConfig[0]).not.toBe(raw.rateConfig[0]);
    expect(row.game.LOL.odds).not.toBe(raw.game.LOL.odds);
    expect(row.unknownField).toBeUndefined();
  });
  it("retains venue identity nullish fallback, repeated trim and deleted flag distinctions", () => {
    expect(project({ venueMemberId: " member ", venueAccountName: " name " })).toMatchObject({ venueMemberId: "member", venueAccountName: "name" });
    expect(project({ venueMemberId: "", venueId: "fallback", venueAccountName: " " })).toMatchObject({ venueMemberId: undefined, venueAccountName: undefined });
    expect(project({ venueMemberId: null, venueId: 0 })).toMatchObject({ venueMemberId: "0" });
    for (const deletedAt of [0, "", "bad", false]) expect(project({ deletedAt })).toMatchObject({ deletedAt: null, deleted: true });
    expect(project({ DeletedAt: 9, deleted: false })).toMatchObject({ deletedAt: null, deleted: false });
    expect(project({ deletedAt: null, deleted: "false" }).deleted).toBe(true);
  });
  it("preserves inherited raw fields while ignoring symbol and non-enumerable game entries", () => {
    const raw = Object.create({ Provider: "OB", AccountId: 8 });
    const game = { [Symbol("hidden")]: {} };
    Object.defineProperty(game, "hidden", { value: {}, enumerable: false }); raw.game = game;
    expect(project(raw)).toMatchObject({ platform: "OB", accountId: 8, game: {} });
  });
  it("propagates field coercion failures in the existing read order", () => {
    const trace = [], error = Error("fixture coercion");
    const raw = { get gateway() { trace.push("gateway"); return { toString() { trace.push("gateway-string"); throw error; } }; }, get provider() { trace.push("provider"); return "OB"; } };
    expect(() => project(raw)).toThrow(error);
    expect(trace).toEqual(["gateway", "gateway-string"]);
    expect(() => project({ balance: Symbol("fixture") })).toThrow(TypeError);
  });
  it("reads selected token and optional string fields repeatedly without caching", () => {
    const reads = [];
    const raw = { provider: "OB", get token() { reads.push("token"); return "fixture"; }, get referer() { reads.push("referer"); return "fixture"; } };
    project(raw);
    expect(reads).toEqual(["token", "token", "referer", "referer", "token"]);
  });
});
