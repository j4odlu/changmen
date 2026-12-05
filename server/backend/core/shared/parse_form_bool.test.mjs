import { describe, expect, it } from "vitest";
import { parseFormBool } from "./parse_form_bool.ts";

describe("parseFormBool form compatibility", () => {
  it.each([true, 1, "1", "true", " TRUE ", "\t1\r\n"])("accepts explicit true: %j", value => {
    expect(parseFormBool(value)).toBe(true);
  });
  it.each([false, 0, -0, "0", "false", " FALSE ", "", " \t\r\n"])("accepts explicit false: %j", value => {
    expect(parseFormBool(value)).toBe(false);
  });
  it("preserves JavaScript truthiness for all other form values", () => {
    for (const value of [null, undefined, NaN, 0n]) expect(parseFormBool(value)).toBe(false);
    for (const value of [2, -1, Infinity, 1n, "00", "off", "no", [], {}, new Boolean(false), Symbol("value")]) {
      expect(parseFormBool(value)).toBe(true);
    }
  });
  it("does not coerce objects or inspect their properties", () => {
    const value = new Proxy({}, { get() { throw new Error("must not read"); } });
    expect(parseFormBool(value)).toBe(true);
    expect(parseFormBool({ [Symbol.toPrimitive]() { throw new Error("must not coerce"); } })).toBe(true);
  });
});
