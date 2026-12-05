import { describe, expect, it } from "vitest";
import { encodeClipboardCredential as encode, parseClipboardCredential as parse } from "./clipboard_credential.js";

const base64 = value => Buffer.from(JSON.stringify(value)).toString("base64");
const decoded = value => JSON.parse(Buffer.from(value, "base64").toString("utf8"));

describe("clipboard credential legacy wire behavior", () => {
  it("rejects falsy and whitespace input before decode", () => {
    for (const input of [null, undefined, false, 0, "", " \t\n"]) expect(() => parse(input)).toThrow("剪贴板为空");
    expect(() => parse("invalid-fixture")).toThrow(/^凭证解析失败: /);
  });
  it("rejects primitive payloads and checks gateway before provider", () => {
    for (const payload of [null, false, 7, "fixture"]) expect(() => parse(base64(payload))).toThrow("凭证格式无效");
    for (const payload of [{}, [], { provider: "OB" }, { gateway: [], provider: "OB" }]) expect(() => parse(base64(payload))).toThrow("缺少 gateway");
    expect(() => parse(base64({ gateway: "host" }))).toThrow("缺少 provider");
  });
  it("stringifies and filters gateways without trimming or deduplicating them", () => {
    const result = parse(base64({ provider: " OB ", gateway: ["", " ", null, false, 0, {}, " "] }));
    expect(result).toMatchObject({ provider: " OB ", gateways: [" ", "null", "false", "0", "[object Object]", " "], gateway: " " });
    expect(parse(base64({ provider: 7, gateway: "host/" })).provider).toBe("7");
    expect(() => parse(base64({ provider: "OB", gateway: 7 }))).toThrow("缺少 gateway");
  });
  it("preserves raw token, referer and userAgent with nullish defaults", () => {
    for (const value of [false, 0, {}, [], "fixture"]) {
      const result = parse(base64({ provider: "OB", gateway: "host", token: value, referer: value, userAgent: value }));
      expect(result).toMatchObject({ token: value, referer: value, userAgent: value });
    }
    expect(parse(base64({ provider: "OB", gateway: "host", token: null }))).toEqual({ provider: "OB", token: "", referer: "", userAgent: "", gateways: ["host"], gateway: "host" });
  });
  it("keeps provider truthiness rules and exact output field order", () => {
    for (const provider of [false, 0, "", null]) expect(() => parse(base64({ provider, gateway: "host" }))).toThrow("缺少 provider");
    expect(parse(base64({ provider: {}, gateway: "host" })).provider).toBe("[object Object]");
    expect(Object.keys(parse(base64({ provider: "OB", gateway: "host" })))).toEqual(["provider", "token", "referer", "userAgent", "gateways", "gateway"]);
  });
  it("encodes the existing field order and omits falsy userAgent", () => {
    const result = encode({ provider: "OB", token: "fixture", referer: false, gateway: "host", userAgent: "agent" });
    expect(Buffer.from(result, "base64").toString()).toBe('{"provider":"OB","token":"fixture","referer":"","gateway":["host"],"userAgent":"agent"}');
    for (const userAgent of [undefined, null, false, 0, ""]) expect(decoded(encode({ provider: "OB", gateway: "host", userAgent }))).not.toHaveProperty("userAgent");
  });
  it("prefers gateways arrays even when empty and leaves their elements raw", () => {
    expect(decoded(encode({ gateways: [], gateway: "fallback" })).gateway).toEqual([]);
    expect(decoded(encode({ gateways: [null, 0, "", false, {}], gateway: "fallback" })).gateway).toEqual([null, 0, "", false, {}]);
    expect(decoded(encode({ gateways: "ignored", gateway: 0 })).gateway).toEqual([]);
    expect(decoded(encode({ gateway: ["nested"] })).gateway).toEqual([["nested"]]);
  });
  it("preserves undefined omission and JSON failure behavior", () => {
    expect(decoded(encode({}))).toEqual({ referer: "", gateway: [] });
    expect(() => encode(null)).toThrow(TypeError);
    expect(() => encode({ token: 1n })).toThrow(TypeError);
    const cyclic = {}; cyclic.self = cyclic;
    expect(() => encode({ token: cyclic })).toThrow(TypeError);
  });
  it("preserves String coercion boundaries and repeats input conversion", () => {
    let reads = 0;
    const text = { toString() { reads++; return base64({ provider: "OB", gateway: "host" }); } };
    expect(parse(text).gateway).toBe("host");
    expect(reads).toBe(2);
    const failure = Error("fixture");
    expect(() => parse({ toString() { throw failure; } })).toThrow(failure);
    let count = 0;
    expect(() => parse({ toString() { if (++count === 2) throw failure; return "nonempty"; } })).toThrow("凭证解析失败: fixture");
  });
  it("keeps getter order and avoids mutating frozen encoding inputs", () => {
    const trace = [], raw = new Proxy({ provider: "OB", token: "fixture", gateway: "host", userAgent: "agent" }, { get(target, key) { trace.push(key); return target[key]; } });
    encode(raw);
    expect(trace).toEqual(["provider", "token", "referer", "gateways", "gateway", "userAgent", "userAgent"]);
    expect(decoded(encode(Object.freeze({ provider: "OB", gateways: Object.freeze(["host"]) })))).toMatchObject({ gateway: ["host"] });
  });
});
