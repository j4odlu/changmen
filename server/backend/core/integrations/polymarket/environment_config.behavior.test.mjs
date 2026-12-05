import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as pm from "./relayer_config.js";
import * as pf from "../predictfun/house_credentials.js";
import * as fees from "../predictfun/pf_changmen_fee_config.js";
const keys = ["RELAYER_API_KEY", "RELAYER_API_KEY_ADDRESS", "RELAYER_API_KEY_OWNER", "POLY_BUILDER_API_KEY", "POLY_BUILDER_KEY", "POLY_BUILDER_SECRET", "POLY_BUILDER_PASSPHRASE", "POLYMARKET_RELAYER_AUTH", "POLYMARKET_RELAYER_URL", "PREDICT_FUN_API_BASE", "PREDICT_FUN_API_KEY", "PREDICT_FUN_PRIVY_PRIVATE_KEY", "PREDICT_FUN_MASTER_PRIVATE_KEY", "PREDICT_FUN_PREDICT_ACCOUNT", "PF_HOUSE_MAX_STAKE_USDT"];
const api = () => { vi.stubEnv("RELAYER_API_KEY", " synthetic-api-key "); vi.stubEnv("RELAYER_API_KEY_ADDRESS", " synthetic-address "); };
const builder = () => { vi.stubEnv("POLY_BUILDER_API_KEY", " synthetic-builder-key "); vi.stubEnv("POLY_BUILDER_SECRET", " synthetic-secret "); vi.stubEnv("POLY_BUILDER_PASSPHRASE", " synthetic-passphrase "); };
beforeEach(() => { for (const key of keys) vi.stubEnv(key, undefined); });
afterEach(() => { vi.unstubAllEnvs(); });
describe("PM Relayer environment compatibility", () => {
  it("returns undefined when the API key or its address is missing", () => {
    expect(pm.loadPolymarketRelayerApiKeyAuth()).toBeUndefined(); vi.stubEnv("RELAYER_API_KEY", "synthetic"); expect(pm.loadPolymarketRelayerApiKeyAuth()).toBeUndefined();
  });
  it("trims credentials and prefers the explicit address to its owner alias", () => {
    api(); vi.stubEnv("RELAYER_API_KEY_OWNER", "ignored"); expect(pm.loadPolymarketRelayerApiKeyAuth()).toEqual({ RELAYER_API_KEY: "synthetic-api-key", RELAYER_API_KEY_ADDRESS: "synthetic-address" });
  });
  it("uses the owner alias only when the raw explicit address is falsy", () => {
    api(); vi.stubEnv("RELAYER_API_KEY_ADDRESS", ""); vi.stubEnv("RELAYER_API_KEY_OWNER", " synthetic-owner "); expect(pm.loadPolymarketRelayerApiKeyAuth().RELAYER_API_KEY_ADDRESS).toBe("synthetic-owner");
    vi.stubEnv("RELAYER_API_KEY_ADDRESS", " "); expect(pm.loadPolymarketRelayerApiKeyAuth()).toBeUndefined();
  });
  it("keeps builder aliases and all three required fields", () => {
    vi.stubEnv("POLY_BUILDER_KEY", " synthetic-alias "); vi.stubEnv("POLY_BUILDER_SECRET", " synthetic-secret "); vi.stubEnv("POLY_BUILDER_PASSPHRASE", " synthetic-passphrase "); expect(pm.loadPolymarketBuilderCreds()).toEqual({ key: "synthetic-alias", secret: "synthetic-secret", passphrase: "synthetic-passphrase" });
    vi.stubEnv("POLY_BUILDER_API_KEY", " "); expect(pm.loadPolymarketBuilderCreds()).toBeUndefined(); vi.stubEnv("POLY_BUILDER_API_KEY", "synthetic-primary"); vi.stubEnv("POLY_BUILDER_SECRET", " "); expect(pm.loadPolymarketBuilderCreds()).toBeUndefined();
  });
  const modes = [];
  for (const forced of [undefined, "", "relayer_api_key", "builder_hmac", " BUILDER_HMAC ", "unsupported"]) for (const availability of ["none", "api", "builder", "both"]) modes.push([forced, availability]);
  it.each(modes)("retains forced-mode validation and fallback priority: %j %s", (forced, availability) => {
    if (["api", "both"].includes(availability)) api(); if (["builder", "both"].includes(availability)) builder(); vi.stubEnv("POLYMARKET_RELAYER_AUTH", forced);
    const normalized = String(forced || "").trim().toLowerCase(), hasApi = ["api", "both"].includes(availability), hasBuilder = ["builder", "both"].includes(availability);
    const expected = normalized === "relayer_api_key" && hasApi ? "relayer_api_key" : normalized === "builder_hmac" && hasBuilder ? "builder_hmac" : hasBuilder ? "builder_hmac" : hasApi ? "relayer_api_key" : null;
    expect(pm.getPolymarketRelayerAuthMode()).toBe(expected); expect(pm.isPolymarketRelayerConfigured()).toBe(expected !== null);
  });
  it.each([[undefined, "https://relayer-v2.polymarket.com"], ["", "https://relayer-v2.polymarket.com"], ["  https://synthetic.invalid///  ", "https://synthetic.invalid"], [" ", ""], ["////", ""], ["https://synthetic.invalid/path?q=1/", "https://synthetic.invalid/path?q=1"]])("preserves Relayer URL normalization: %j", (value, expected) => {
    vi.stubEnv("POLYMARKET_RELAYER_URL", value); expect(pm.getPolymarketRelayerUrl()).toBe(expected);
  });
  it("reads changing environment values at call time and returns fresh credential objects", () => {
    api(); const first = pm.loadPolymarketRelayerApiKeyAuth(), second = pm.loadPolymarketRelayerApiKeyAuth(); expect(first).toEqual(second); expect(first).not.toBe(second); builder(); expect(pm.getPolymarketRelayerAuthMode()).toBe("builder_hmac");
  });
});
describe("Predict.fun environment compatibility", () => {
  it.each([[undefined, "https://api.predict.fun"], ["", "https://api.predict.fun"], ["https://synthetic.invalid///", "https://synthetic.invalid"], [" https://synthetic.invalid/ ", " https://synthetic.invalid/ "], [" ", " "], ["////", ""]])("preserves API base behavior without adding trim: %j", (value, expected) => {
    vi.stubEnv("PREDICT_FUN_API_BASE", value); expect(pf.resolvePredictFunApiBase()).toBe(expected);
  });
  it("uses only API key readiness, without requiring a legacy house private key", () => {
    expect(pf.isPredictFunHouseConfigured()).toBe(false); vi.stubEnv("PREDICT_FUN_PRIVY_PRIVATE_KEY", "synthetic-private"); expect(pf.isPredictFunHouseConfigured()).toBe(false); vi.stubEnv("PREDICT_FUN_API_KEY", " synthetic-api "); expect(pf.resolvePredictFunApiKey()).toBe("synthetic-api"); expect(pf.isPredictFunHouseConfigured()).toBe(true);
  });
  it("preserves legacy private-key alias priority before trimming", () => {
    vi.stubEnv("PREDICT_FUN_MASTER_PRIVATE_KEY", " synthetic-master "); expect(pf.resolvePredictFunHouseCredentials()).toEqual({ privateKey: "0xsynthetic-master", predictAccount: undefined });
    vi.stubEnv("PREDICT_FUN_PRIVY_PRIVATE_KEY", " "); expect(pf.resolvePredictFunHouseCredentials()).toBeNull(); vi.stubEnv("PREDICT_FUN_PRIVY_PRIVATE_KEY", " synthetic-primary "); expect(pf.resolvePredictFunHouseCredentials().privateKey).toBe("0xsynthetic-primary");
  });
  it.each([["0xsynthetic", "0xsynthetic"], ["synthetic", "0xsynthetic"], ["0Xsynthetic", "0x0Xsynthetic"], ["0x", "0x"]])("keeps the existing case-sensitive prefix behavior: %s", (raw, expected) => {
    vi.stubEnv("PREDICT_FUN_PRIVY_PRIVATE_KEY", raw); vi.stubEnv("PREDICT_FUN_PREDICT_ACCOUNT", " synthetic-account "); expect(pf.resolvePredictFunHouseCredentials()).toEqual({ privateKey: expected, predictAccount: "synthetic-account" });
  });
  it.each([[undefined, 500], ["", 500], ["0", 500], ["-1", 500], ["Infinity", 500], ["NaN", 500], ["bad", 500], ["1.5", 1.5], ["0x10", 16], ["1000", 1000]])("preserves the deprecated stake limit conversion: %j", (value, expected) => {
    vi.stubEnv("PF_HOUSE_MAX_STAKE_USDT", value); expect(pf.resolvePfHouseMaxStakeUsdt()).toBe(expected);
  });
  it("keeps all removed fee exports as the original functions returning zero", () => {
    for (const key of ["resolvePfChangmenFeeRateBps", "resolvePfChangmenBuyFeeRateBps", "resolvePfChangmenSellFeeRateBps"]) { expect(pf[key]).toBe(fees[key]); expect(pf[key]()).toBe(0); }
  });
  it("does not cache readiness or legacy credentials between calls", () => {
    vi.stubEnv("PREDICT_FUN_API_KEY", "synthetic-api"); expect(pf.isPredictFunHouseConfigured()).toBe(true); vi.stubEnv("PREDICT_FUN_API_KEY", " "); expect(pf.isPredictFunHouseConfigured()).toBe(false); expect(pf.resolvePredictFunHouseCredentials()).toBeNull();
  });
});
