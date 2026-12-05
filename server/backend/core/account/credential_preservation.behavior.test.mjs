import { describe, expect, it } from "vitest";
import { preserveStoredAccountToken as preserve } from "./account_token_preserve.js";
import { cloneSportOb, isObEsportToken, isObSportBetToken, mergeSportObPatch, preserveSportObOnAccountSave as save, validateSportObMemberBinding as bind } from "./ob_sport_account.js";

const HEX = "abcdef0123456789", OTHER = "fedcba9876543210", ESPORT = "12345678";

describe("account credential preservation legacy behavior", () => {
  it("preserves explicit own token properties including undefined and null", () => {
    for (const key of ["token", "Token"]) for (const value of [undefined, null, "", 0, false]) {
      const incoming = { [key]: value }, out = preserve(incoming, { token: "stored" });
      expect(out).toEqual(incoming);
      expect(Object.hasOwn(out, key)).toBe(true);
      expect(out).not.toBe(incoming);
    }
  });
  it("uses stored nullish aliases, trims only for presence and retains the raw value", () => {
    expect(preserve({}, { token: " padded " }).token).toBe(" padded ");
    expect(preserve({}, { token: null, Token: "upper" }).token).toBe("upper");
    for (const token of ["", " \t"]) expect(preserve({}, { token, Token: "upper" }).token).toBeUndefined();
    for (const token of [null, undefined]) {
      expect(preserve({}, { token, Token: "upper" }).token).toBe("upper");
      expect(preserve({}, { token }).token).toBeUndefined();
    }
    for (const token of [false, 0, 42]) expect(preserve({}, { token }).token).toBe(token);
    const token = { toString: () => "fixture" };
    expect(preserve({}, { token }).token).toBe(token);
  });
  it("copies enumerable fields and symbols but not inherited or hidden token fields", () => {
    const symbol = Symbol("metadata"), incoming = Object.assign(Object.create({ token: "inherited" }), { nested: {}, [symbol]: 7 });
    Object.defineProperty(incoming, "Token", { value: "hidden" });
    const out = preserve(incoming, { token: "stored" });
    expect(out.token).toBe("stored");
    expect(Object.hasOwn(out, "Token")).toBe(false);
    expect(out[symbol]).toBe(7);
    expect(out.nested).toBe(incoming.nested);
    expect(preserve(["first"], { token: "stored" })).toEqual({ 0: "first", token: "stored" });
    for (const value of [null, undefined, false, "text", 7]) expect(preserve(value, null)).toEqual({});
  });
  it("skips stored token reads when the cloned incoming token is explicit", () => {
    const error = Error("fixture access"), stored = { get token() { throw error; } };
    expect(preserve({ token: undefined }, stored)).toEqual({ token: undefined });
    expect(() => preserve({}, stored)).toThrow(error);
    expect(() => preserve({}, { token: { toString() { throw error; } } })).toThrow(error);
  });
  it("retains exact token shapes, coercion and length boundaries", () => {
    expect(isObSportBetToken(HEX)).toBe(true);
    expect(isObSportBetToken(` ${HEX.toUpperCase()} `)).toBe(true);
    for (const value of ["a".repeat(15), "0x" + HEX, "1".repeat(16), "g".repeat(16), 0, false]) expect(isObSportBetToken(value)).toBe(false);
    expect(isObEsportToken(12345678)).toBe(true);
    expect(isObEsportToken(" 12345678 ")).toBe(true);
    expect(isObEsportToken("1234567")).toBe(false);
    expect(isObEsportToken("１２３４５６７８")).toBe(false);
  });
  it("clones only object sport fields and removes exactly one gateway slash", () => {
    for (const value of [null, undefined, [], "text", 3]) expect(cloneSportOb(value)).toEqual({});
    expect(cloneSportOb({ token: " padded ", gateway: " https://example.test/// ", referer: " ref ", venueMemberId: " id ", venueAccountName: " name ", ignored: 1 })).toEqual({ token: "padded", gateway: "https://example.test//", referer: "ref", venueMemberId: "id", venueAccountName: "name" });
    expect(cloneSportOb({ gateway: "/" })).toEqual({ gateway: "" });
  });
  it("uses truthy sport aliases before trimming without uppercase aliases", () => {
    expect(cloneSportOb({ venueMemberId: 0, uid: " uid ", sessionId: "session", venueAccountName: false, userName: " user " })).toEqual({ venueMemberId: "uid", venueAccountName: "user" });
    expect(cloneSportOb({ venueMemberId: " ", uid: "uid", venueAccountName: " ", userName: "user", Token: HEX })).toEqual({});
  });
  it("checks sport member name before esport presence and compares names case-insensitively", () => {
    expect(bind({ get token() { throw Error("must not read"); } }, {})).toBe("体育会员账号无效");
    expect(bind({ token: "not-esport" }, { venueAccountName: "sport" })).toBe("");
    expect(bind({ token: ESPORT }, { venueAccountName: "sport" })).toBe("电竞会员账号缺失，请先刷新并保存电竞凭证");
    expect(bind({ token: ESPORT, venueAccountName: " Name " }, { venueAccountName: " nAmE " })).toBe("");
    expect(bind({ token: ESPORT, venueAccountName: "one" }, { venueAccountName: "two" })).toBe("体育会员账号 two 与电竞会员账号 one 不一致");
  });
  it("preserves same-token siblings but replaces the group when both tokens differ", () => {
    const stored = { token: HEX, gateway: "old", venueMemberId: "old-id", venueAccountName: "old-name" };
    expect(mergeSportObPatch(stored, { token: ` ${HEX} `, referer: "new" })).toEqual({ ...stored, referer: "new" });
    expect(mergeSportObPatch(stored, { token: OTHER })).toEqual({ token: OTHER });
    expect(mergeSportObPatch({ gateway: "old", venueMemberId: "id" }, { token: OTHER })).toEqual({ gateway: "old", venueMemberId: "id", token: OTHER });
    expect(mergeSportObPatch(stored, { token: " " })).toEqual(stored);
    expect(mergeSportObPatch({ gateway: "old" }, { referer: "new" })).toBeUndefined();
  });
  it("drops incoming sportOb and clones the stored group while preserving shallow siblings", () => {
    const nested = {}, incoming = { provider: "OtherVenue", token: ESPORT, sportOb: { token: OTHER }, nested }, stored = { sportOb: { token: HEX, gateway: "old/" } };
    const out = save(incoming, stored);
    expect(out).toEqual({ provider: "OtherVenue", token: ESPORT, nested, sportOb: { token: HEX, gateway: "old" } });
    expect(out.nested).toBe(nested);
    expect(out.sportOb).not.toBe(stored.sportOb);
    expect(incoming.sportOb.token).toBe(OTHER);
    expect(save({ sportOb: { token: HEX } }, {})).toEqual({});
  });
  it("migrates incoming hex using incoming fields and keeps only a valid stored esport token", () => {
    expect(save({ token: ` ${HEX} `, gateway: "new/", referer: "ref", venueMemberId: "id", venueAccountName: "not-copied" }, { token: ` ${ESPORT} ` })).toEqual({ token: ESPORT, gateway: "new/", referer: "ref", venueMemberId: "id", venueAccountName: "not-copied", sportOb: { token: HEX, gateway: "new", referer: "ref", venueMemberId: "id" } });
    for (const storedToken of [null, "bad", HEX]) expect(save({ token: HEX }, { token: storedToken }).token).toBe("");
  });
  it("prioritizes stored sport credentials over incoming hex migration", () => {
    const out = save({ token: HEX, gateway: "incoming" }, { token: ESPORT, sportOb: { token: OTHER, gateway: "stored" } });
    expect(out.token).toBe(ESPORT);
    expect(out.sportOb).toEqual({ token: OTHER, gateway: "stored" });
  });
  it("migrates cleared legacy hex with stored fields but leaves existing sport groups intact", () => {
    const stored = { token: ` ${HEX} `, gateway: "old/", referer: "old-ref", venueMemberId: "id", venueAccountName: "not-copied" };
    for (const token of [undefined, null, "", " ", false, 0]) expect(save({ token }, stored)).toEqual({ token: "", sportOb: { token: HEX, gateway: "old", referer: "old-ref", venueMemberId: "id" } });
    expect(save({ token: "" }, { ...stored, sportOb: { token: OTHER } })).toEqual({ token: "", sportOb: { token: OTHER } });
    expect(save({ Token: HEX }, {})).toEqual({ Token: HEX });
  });
  it("copies incoming getters once before reading stored sport and token fields", () => {
    const trace = [];
    save({ get token() { trace.push("incoming"); return ESPORT; } }, { get sportOb() { trace.push("sport"); return {}; }, get token() { trace.push("stored"); return ESPORT; } });
    expect(trace).toEqual(["incoming", "sport", "stored"]);
    const error = Error("fixture coercion");
    expect(() => save({}, { token: { toString() { throw error; } } })).toThrow(error);
  });
  it("preserves symbols and shallow references without mutating frozen inputs", () => {
    const symbol = Symbol("fixture"), nested = {}, incoming = Object.freeze({ token: ESPORT, nested, [symbol]: 7 }), stored = Object.freeze({ sportOb: Object.freeze({ token: HEX }) });
    const out = save(incoming, stored);
    expect(out[symbol]).toBe(7);
    expect(out.nested).toBe(nested);
    expect(out.sportOb).toEqual({ token: HEX });
    expect(out).not.toBe(incoming);
  });
});
