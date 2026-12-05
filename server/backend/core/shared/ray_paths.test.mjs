import { describe, expect, it } from "vitest";
import { rayApiPath, rayApiUrl } from "./ray_paths.ts";

describe("RAY gateway path compatibility", () => {
  it.each([
    ["https://ray.example", "match", "/v2/match", "https://ray.example/v2/match"],
    ["https://ray.example/v2///", "/v2/odds", "/odds", "https://ray.example/v2/odds"],
    ["https://ray.example/", "v2/match", "/v2/match", "https://ray.example/v2/match"],
    ["https://ray.example/v2", "//match", "//match", "https://ray.example/v2//match"],
    ["https://ray.example/V2", "/match", "/v2/match", "https://ray.example/V2/v2/match"],
    [null, undefined, "/v2/", "/v2/"],
    [0, false, "/v2/", "/v2/"],
    [" https://ray.example/ ", " match ", "/v2/ match ", " https://ray.example/ /v2/ match "],
  ])("preserves %j + %j", (gateway, apiPath, path, url) => {
    expect(rayApiPath(gateway, apiPath)).toBe(path);
    expect(rayApiUrl(gateway, apiPath)).toBe(url);
  });
  it("keeps gateway coercion order and repeated conversion in URL construction", () => {
    const trace = [];
    const gateway = { [Symbol.toPrimitive]() { trace.push("gateway"); return trace.length === 1 ? "https://ray.example/" : "https://ray.example/v2"; } };
    const apiPath = { [Symbol.toPrimitive]() { trace.push("path"); return "match"; } };
    expect(rayApiUrl(gateway, apiPath)).toBe("https://ray.example/match");
    expect(trace).toEqual(["gateway", "gateway", "path"]);
  });
  it("propagates coercion failures before touching later inputs", () => {
    const failure = new Error("gateway conversion");
    const gateway = { [Symbol.toPrimitive]() { throw failure; } };
    const apiPath = new Proxy({}, { get() { throw new Error("must not read path"); } });
    expect(() => rayApiUrl(gateway, apiPath)).toThrow(failure);
  });
});
