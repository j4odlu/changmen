import { describe, expect, it } from "vitest";
import * as tokens from "./pm_token_strip.js";

const W = `0x${"ab".repeat(20)}`, F = `0x${"cd".repeat(20)}`;
const KEY = `0x${"99".repeat(32)}`; // Synthetic fixture only.
const json = JSON.stringify;
const pm = tokens.toPolymarketPersistToken, pf = tokens.toPredictFunPersistToken;
const scan = tokens.polymarketTokenHasPrivateKeyMaterial;
const wrap = (value, count, mode = "token") => {
  for (let i = 0; i < count; i++) value = { [mode]: mode === "token" ? json(value) : value };
  return value;
};

describe("account token projection preserves legacy runtime behavior", () => {
  it("retains null, undefined, primitive and original whitespace distinctions", () => {
    for (const project of [pm, pf]) {
      expect(project(null)).toBeUndefined();
      expect(project(undefined)).toBe("");
      for (const input of [0, false, {}, [], "[]", "true", "null", "broken"]) expect(project(input)).toBe("");
      expect(project(" \t\n")).toBe(" \t\n");
    }
    for (const input of [null, undefined, {}, [], 1, "", "[]"]) expect(scan(input)).toBe(false);
    expect(pm("{}")).toBe("{}");
    expect(pf("{}")).toBe("");
  });
  it("accepts JSON and base64 objects while preserving output field order", () => {
    const input = json({ funder: F, walletAddress: W, apiCreds: { secret: "b", apiKey: "a", passphrase: "c" }, junk: 1 });
    const expected = json({ walletAddress: W, funder: F, signatureType: "3", apiCreds: { apiKey: "a", secret: "b", passphrase: "c" } });
    expect(pm(input)).toBe(expected);
    expect(pm(Buffer.from(input).toString("base64"))).toBe(expected);
    expect(pf(Buffer.from(json({ address: W })).toString("base64"))).toBe(json({ predictAccount: W }));
  });
  it("retains the original raw-key regular expression", () => {
    expect(scan(KEY)).toBe(true);
    expect(scan(`0${"9".repeat(64)}`)).toBe(true);
    expect(scan("9".repeat(64))).toBe(false);
    expect(scan(`0X${"9".repeat(64)}`)).toBe(false);
    expect(pm(KEY)).toBe("");
  });
  it("unwraps only lowercase token and stops after eight levels", () => {
    expect(pm(json(wrap({ walletAddress: W }, 8)))).toBe(json({ walletAddress: W }));
    expect(pm(json(wrap({ walletAddress: W }, 9)))).toBe("{}");
    expect(pm(json({ walletAddress: F, token: json({ walletAddress: W }) }))).toBe(json({ walletAddress: W }));
    for (const token of ["bad", "[]", " ", 9]) expect(pm(json({ walletAddress: W, token }))).toBe(json({ walletAddress: W }));
    expect(pm(json({ walletAddress: W, Token: json({ walletAddress: F }) }))).toBe(json({ walletAddress: W }));
  });
  it("uses nullish address priority without normalizing address case", () => {
    const upper = `0x${"AB".repeat(20)}`;
    expect(pm(json({ walletAddress: ` ${upper} `, funderAddress: upper }))).toBe(json({ walletAddress: upper, funder: upper }));
    expect(pm(json({ walletAddress: "", address: W, funder: "bad", funderAddress: F }))).toBe("{}");
    expect(pm(json({ walletAddress: null, address: W }))).toBe(json({ walletAddress: W }));
    expect(pm(json({ walletAddress: `0X${"ab".repeat(20)}` }))).toBe("{}");
  });
  it("preserves numeric versus string signature types and inferred fallback", () => {
    for (const value of [0, 1, 2, 3, "0", " 2 ", [3]]) {
      const expected = typeof value === "number" ? value : String(value).trim();
      expect(pm(json({ signatureType: value }))).toBe(json({ signatureType: expected }));
    }
    for (const value of [null, "", 4, -1, true, {}, "01"]) {
      expect(pm(json({ signatureType: value }))).toBe("{}");
      expect(pm(json({ walletAddress: W, funder: F, signatureType: value }))).toBe(json({ walletAddress: W, funder: F, signatureType: "3" }));
    }
  });
  it("requires complete API credentials and preserves alias precedence", () => {
    expect(pm(json({ key: " a ", apiSecret: " b ", passphrase: 3 }))).toBe(json({ apiCreds: { apiKey: "a", secret: "b", passphrase: "3" } }));
    for (const apiCreds of [{}, { apiKey: "", key: "a", secret: "b", passphrase: "c" }, { apiKey: "a", secret: KEY, passphrase: "c" }]) {
      expect(pm(json({ apiCreds, apiKey: "outer", secret: "outer", passphrase: "outer" }))).toBe("{}");
    }
    expect(pm(json({ apiCreds: [], api_key: "a", api_secret: "b", passphrase: "c" }))).toBe(json({ apiCreds: { apiKey: "a", secret: "b", passphrase: "c" } }));
  });
  it("projects PredictFun with its ordered aliases and a single field", () => {
    for (const field of ["predictAccount", "predict_account", "walletAddress", "address"]) expect(pf(json({ [field]: W, junk: 1 }))).toBe(json({ predictAccount: W }));
    expect(pf(json({ predictAccount: "", predict_account: W }))).toBe("");
    expect(pf(json({ predictAccount: null, walletAddress: W }))).toBe(json({ predictAccount: W }));
    expect(pf(json({ predictAccount: W, privateKey: KEY }))).toBe(json({ predictAccount: W }));
  });
  it("scans property names, arrays and encoded nested strings", () => {
    for (const name of ["privateKey", "PRIVATE_KEY", "privyPrivateKey", "PRIVY_PRIVATE_KEY"]) expect(scan(json({ [name]: null }))).toBe(true);
    for (const name of ["private-key", "privateKeys", " privateKey"]) expect(scan(json({ [name]: "fixture" }))).toBe(false);
    for (const value of [[KEY], json({ privateKey: "fixture" }), Buffer.from(json({ privyPrivateKey: "fixture" })).toString("base64")]) expect(scan(json({ nested: value }))).toBe(true);
  });
  it("preserves separate object and encoded-string scan depth limits", () => {
    expect(scan(json(wrap({ privateKey: "fixture" }, 12, "child")))).toBe(true);
    expect(scan(json(wrap({ privateKey: "fixture" }, 13, "child")))).toBe(false);
    expect(scan(json(wrap({ privateKey: "fixture" }, 6)))).toBe(true);
    expect(scan(json(wrap({ privateKey: "fixture" }, 7)))).toBe(false);
  });
  it("recognizes all provider aliases without trimming or changing nullish priority", () => {
    for (const field of ["provider", "Provider", "platform", "Platform"]) {
      for (const provider of ["PM", "Polymarket", "PF", "PredictFun", "predict.fun"]) {
        const row = { [field]: provider, token: KEY };
        expect(tokens.enforcePolymarketPersistDto([row]).ok).toBe(false);
      }
    }
    for (const row of [{ provider: " PM ", token: KEY }, { provider: "", Provider: "PM", token: KEY }]) {
      expect(tokens.enforcePolymarketPersistDto([row])).toEqual({ ok: true });
      expect(row.token).toBe(KEY);
    }
  });
  it("rejects an entire save before projecting any earlier row", () => {
    const rows = [{ provider: "PM", token: json({ walletAddress: W, junk: true }) }, { provider: "PF", token: KEY }];
    const before = structuredClone(rows);
    expect(tokens.enforcePolymarketPersistDto(rows)).toEqual({ ok: false, msg: "PredictFun token 禁止包含私钥；请使用本机钱包仓，仅提交 predictAccount" });
    expect(rows).toEqual(before);
    rows[1].provider = "PM";
    expect(tokens.enforcePolymarketPersistDto(rows).msg).toBe("Polymarket token 禁止包含私钥；请使用本机钱包仓，仅提交 walletAddress/funder/apiCreds/signatureType");
  });
  it("checks the nullish token selection then projects both token spellings", () => {
    const row = { provider: "PM", token: "", Token: KEY };
    expect(tokens.enforcePolymarketPersistDto([row])).toEqual({ ok: true });
    expect(row).toEqual({ provider: "PM", token: "", Token: "" });
    expect(tokens.enforcePolymarketPersistDto([{ provider: "PF", token: null, Token: KEY }]).ok).toBe(false);
    const untouched = { provider: "PM", token: null, Token: undefined };
    expect(tokens.projectPolymarketAccountRow(untouched)).toBe(untouched);
    expect(untouched).toEqual({ provider: "PM", token: null, Token: undefined });
  });
  it("preserves in-place references, non-array input and deprecated alias identity", () => {
    for (const input of [null, undefined, 0, "text", {}]) {
      expect(tokens.projectPolymarketAccountTokens(input)).toBe(input);
      expect(tokens.enforcePolymarketPersistDto(input)).toEqual({ ok: true });
    }
    const row = { provider: "PM", token: json({ address: W }) }, rows = [null, 0, row];
    expect(tokens.projectPolymarketAccountTokens(rows)).toBe(rows);
    expect(rows[2]).toBe(row);
    expect(row.token).toBe(json({ walletAddress: W }));
    expect(tokens.stripPrivateKeyFromAccountRow).toBe(tokens.projectPolymarketAccountRow);
    expect(tokens.stripPrivateKeysFromAccountList).toBe(tokens.projectPolymarketAccountTokens);
    expect(tokens.stripPolymarketPrivateKeyFromToken).toBe(pm);
  });
  it("reads token before provider classification and propagates access errors", () => {
    const trace = [], error = Error("fixture access");
    const row = { get token() { trace.push("token"); throw error; }, get provider() { trace.push("provider"); return "OB"; } };
    expect(() => tokens.enforcePolymarketPersistDto([row])).toThrow(error);
    expect(trace).toEqual(["token"]);
  });
  it("preserves already-applied projections when a later assignment throws", () => {
    const row = { provider: "PM", token: json({ address: W, junk: 1 }) };
    const frozen = Object.freeze({ provider: "PF", token: json({ address: F }) });
    expect(() => tokens.projectPolymarketAccountTokens([row, frozen])).toThrow(TypeError);
    expect(row.token).toBe(json({ walletAddress: W }));
    expect(frozen.token).toBe(json({ address: F }));
  });
});
