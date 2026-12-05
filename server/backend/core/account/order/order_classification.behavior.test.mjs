import { describe, expect, it } from "vitest";
import {
  orderRaw, predictionSellBuyIdFromRaw, isPredictionBuyRawRow,
  isPredictionSellRawRow, isPredictionSellForCount, predictionSellMetaFromSave,
} from "./kinds.js";
import { parseNum, normalizePmMatchResult } from "./order_values.js";

describe("order classification and field conversion behavior", () => {
  it("keeps object raw identity and rejects arrays and primitive raw values", () => {
    const raw = Object.freeze({ pmSide: "sell" });
    expect(orderRaw(Object.create({ raw }))).toBe(raw);
    for (const value of [null, undefined, [], "x", 7, false, () => {}]) {
      const row = { raw: value };
      expect(orderRaw(row)).toEqual({});
      expect(orderRaw(row)).not.toBe(orderRaw(row));
    }
    expect(orderRaw(null)).toEqual({});
  });

  it("retains repeated raw getter reads and propagates getter failures", () => {
    const raw = { pmSide: "sell" }, trace = [];
    const row = { get raw() { trace.push("raw"); return raw; } };
    expect(orderRaw(row)).toBe(raw);
    expect(trace).toEqual(["raw", "raw", "raw", "raw"]);
    const failure = Error("raw failed");
    expect(() => orderRaw({ get raw() { throw failure; } })).toThrow(failure);
  });

  it("trims providers with exact case and lowercases sides without trimming", () => {
    for (const [provider, sideKey, idKey] of [["Polymarket", "pmSide", "pmBuyOrderId"], ["PredictFun", "pfSide", "pfBuyOrderId"]]) {
      const row = { provider: ` ${provider} `, raw: { [sideKey]: "SeLL", [idKey]: " buy " } };
      expect(predictionSellBuyIdFromRaw(row)).toBe("buy");
      expect(isPredictionBuyRawRow(row)).toBe(false);
      expect(isPredictionSellRawRow(row)).toBe(true);
      expect(isPredictionSellForCount(row)).toBe(true);
      expect(isPredictionSellForCount({ ...row, provider: provider.toLowerCase() })).toBe(false);
      const spaced = { ...row, raw: { ...row.raw, [sideKey]: " SELL " } };
      expect(isPredictionBuyRawRow(spaced)).toBe(true);
      expect(isPredictionSellForCount(spaced)).toBe(false);
    }
  });

  it("keeps orphan sells excluded from counts without treating them as linked sells", () => {
    for (const [provider, sideKey, idKey] of [["Polymarket", "pmSide", "pmBuyOrderId"], ["PredictFun", "pfSide", "pfBuyOrderId"]]) {
      for (const parent of [undefined, null, "", " ", 0, false]) {
        const row = { provider, raw: { [sideKey]: "sell", [idKey]: parent } };
        expect(isPredictionSellForCount(row)).toBe(true);
        expect(isPredictionSellRawRow(row)).toBe(false);
        expect(isPredictionBuyRawRow(row)).toBe(false);
      }
      expect(isPredictionBuyRawRow({ provider })).toBe(true);
      expect(isPredictionBuyRawRow({ provider, raw: [] })).toBe(true);
    }
    expect(isPredictionBuyRawRow({ provider: "OB" })).toBe(false);
  });

  it("uses only the matching venue fields and ignores Type aliases", () => {
    const row = { provider: "Polymarket", Type: "PredictFun", raw: { pfSide: "sell", pfBuyOrderId: "pf" } };
    expect(isPredictionBuyRawRow(row)).toBe(true);
    expect(predictionSellBuyIdFromRaw(row)).toBe("");
    expect(isPredictionSellForCount({ Type: "Polymarket", raw: { pmSide: "sell" } })).toBe(false);
  });

  it("uses nullish save precedence independently for side and parent", () => {
    for (const [provider, sideKey, idKey] of [["Polymarket", "pmSide", "pmBuyOrderId"], ["PredictFun", "pfSide", "pfBuyOrderId"]]) {
      const previous = Object.freeze({ [sideKey]: "SELL", [idKey]: " previous " });
      expect(predictionSellMetaFromSave({ [sideKey]: null }, previous, provider)).toEqual({ isSell: true, buyOrderId: "previous" });
      expect(predictionSellMetaFromSave({ [sideKey]: "", [idKey]: 0 }, previous, provider)).toEqual({ isSell: false, buyOrderId: "0" });
      expect(predictionSellMetaFromSave({ [sideKey]: "sell", [idKey]: false }, previous, provider)).toEqual({ isSell: true, buyOrderId: "false" });
      expect(predictionSellMetaFromSave({ [sideKey]: " SELL ", [idKey]: "" }, previous, provider)).toEqual({ isSell: false, buyOrderId: "" });
    }
  });

  it("does not access save inputs for unknown providers or add guards for known providers", () => {
    const poison = new Proxy({}, { get() { throw Error("unexpected access"); } });
    expect(predictionSellMetaFromSave(poison, poison, "OB")).toEqual({ isSell: false, buyOrderId: "" });
    expect(predictionSellMetaFromSave(null, null, null)).toEqual({ isSell: false, buyOrderId: "" });
    expect(() => predictionSellMetaFromSave(null, {}, "Polymarket")).toThrow(TypeError);
    expect(() => predictionSellMetaFromSave({}, null, "PredictFun")).toThrow(TypeError);
    expect(predictionSellMetaFromSave({ pmSide: "sell", pmBuyOrderId: "x" }, null, "Polymarket")).toEqual({ isSell: true, buyOrderId: "x" });
  });

  it("preserves save property read and coercion order without mutating frozen inputs", () => {
    const trace = [], incoming = {}, previous = {};
    for (const [target, label, key, value] of [[incoming, "new", "pmSide", null], [previous, "old", "pmSide", { toString() { trace.push("side:String"); return "SELL"; } }], [incoming, "new", "pmBuyOrderId", " parent "]]) {
      Object.defineProperty(target, key, { get() { trace.push(`${label}:${key}`); return value; } });
    }
    expect(predictionSellMetaFromSave(Object.freeze(incoming), Object.freeze(previous), "Polymarket")).toEqual({ isSell: true, buyOrderId: "parent" });
    expect(trace).toEqual(["new:pmSide", "old:pmSide", "side:String", "new:pmBuyOrderId"]);
  });

  it("keeps Number coercion including empty values, hexadecimal, and negative zero", () => {
    for (const value of [null, false, "", " ", []]) expect(parseNum(value, 99)).toBe(0);
    expect(parseNum("0x10")).toBe(16);
    expect(parseNum(["2.5"])).toBe(2.5);
    expect(parseNum(-0)).toBe(-0);
    expect(parseNum({ valueOf: () => 3 })).toBe(3);
    expect(parseNum(2n)).toBe(2);
  });

  it("returns nonnumeric fallbacks unchanged and applies the default only to undefined", () => {
    const fallback = Object.freeze({ sentinel: true });
    for (const value of [undefined, NaN, Infinity, -Infinity, "invalid", [1, 2]]) {
      expect(parseNum(value)).toBe(0);
      expect(parseNum(value, undefined)).toBe(0);
      expect(parseNum(value, fallback)).toBe(fallback);
      expect(parseNum(value, null)).toBe(null);
      expect(parseNum(value, "raw")).toBe("raw");
    }
    expect(parseNum("2", fallback)).toBe(2);
  });

  it("propagates numeric coercion errors without returning the fallback", () => {
    expect(() => parseNum(Symbol("n"), 9)).toThrow(TypeError);
    const failure = Error("valueOf");
    expect(() => parseNum({ valueOf() { throw failure; } }, 9)).toThrow(failure);
  });

  it("normalizes only the three existing PM settlement outcomes", () => {
    for (const value of ["WIN", " Win ", "\nwin\t"]) expect(normalizePmMatchResult(value)).toBe("win");
    expect(normalizePmMatchResult(" LOSE ")).toBe("lose");
    expect(normalizePmMatchResult(" EQUAL_SPLIT ")).toBe("equal_split");
    for (const value of [null, undefined, "", "draw", "equal split", "won", 0, false, Symbol("win")]) expect(normalizePmMatchResult(value)).toBeUndefined();
    expect(normalizePmMatchResult({ toString: () => " WIN " })).toBe("win");
    const failure = Error("toString");
    expect(() => normalizePmMatchResult({ toString() { throw failure; } })).toThrow(failure);
  });
});
