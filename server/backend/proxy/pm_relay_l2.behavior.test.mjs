import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ auth: vi.fn(), refresh: vi.fn(), accounts: vi.fn(), sign: vi.fn(), fetch: vi.fn(), signal: {} }));
vi.mock("../core/auth/http_identity.js", () => ({ requireHttpUser: h.auth }));
vi.mock("../core/db/store.js", () => ({ refreshAccountsFromRdsIfEmpty: h.refresh }));
vi.mock("../core/esport-api/store.js", () => ({ default: { getAccountsForUser: h.accounts } }));
vi.mock("../core/integrations/polymarket/clob_l2.js", () => ({ buildPolymarketL2HeadersFromToken: h.sign }));
const { resolvePmRelayL2Headers } = await import("./pm_relay_l2.js");
function fixture() {
  return { req: { method: "POST", headers: { "x-pm-account-id": "acct-1", "x-pm-l2-path": "/order", cookie: "synthetic-cookie" } }, options: { method: "post", targetUrl: "https://pm.invalid/order?x=1", body: '{"synthetic":true}' } };
}
const call = ({ req, options } = fixture()) => resolvePmRelayL2Headers(req, options);
let timeout;
beforeEach(() => {
  h.auth.mockReset().mockResolvedValue({ user: { id: "user-a" } }); h.refresh.mockReset().mockResolvedValue([]);
  h.accounts.mockReset().mockReturnValue([{ accountId: "acct-1", provider: "Polymarket", token: "synthetic-token" }]);
  h.sign.mockReset().mockReturnValue({ POLY_SIGNATURE: "synthetic-signature" });
  h.fetch.mockReset().mockResolvedValue({ text: async () => "1700000000.9" }); vi.stubGlobal("fetch", h.fetch); timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(h.signal);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("PM relay L2 header compatibility", () => {
  it("returns null before authentication if either routing header is absent", async () => {
    for (const key of ["x-pm-account-id", "x-pm-l2-path"]) { const f = fixture(); delete f.req.headers[key]; expect(await call(f)).toBeNull(); }
    expect(h.auth).not.toHaveBeenCalled(); expect(h.refresh).not.toHaveBeenCalled(); expect(h.fetch).not.toHaveBeenCalled();
  });
  it("trims routing headers and uses only the first array value", async () => {
    const f = fixture(); f.req.headers["x-pm-account-id"] = [" acct-1 ", "ignored"]; f.req.headers["x-pm-l2-path"] = [" /order ", "ignored"]; await call(f); expect(h.sign.mock.calls[0][2]).toBe("/order");
  });
  it("retains empty first array values without using subsequent entries", async () => {
    for (const value of [[null, "acct-1"], [" ", "acct-1"], []]) { const f = fixture(); f.req.headers["x-pm-account-id"] = value; expect(await call(f)).toBeNull(); }
    expect(h.auth).not.toHaveBeenCalled();
  });
  it("passes the original request to unified authentication with alwaysCsrf true", async () => {
    const f = fixture(); await call(f); expect(h.auth.mock.calls).toEqual([[f.req, { alwaysCsrf: true }]]); expect(h.auth.mock.calls[0][0]).toBe(f.req);
  });
  it("passes authentication errors through without accessing accounts or signing", async () => {
    h.auth.mockResolvedValue({ error: { status: 403, body: { error: "csrf failed", code: "synthetic" } } }); expect(await call()).toEqual({ error: { status: 403, msg: "csrf failed" } }); expect(h.refresh).not.toHaveBeenCalled(); expect(h.accounts).not.toHaveBeenCalled(); expect(h.sign).not.toHaveBeenCalled();
  });
  it("waits for authentication before refreshing accounts", async () => {
    let release; h.auth.mockReturnValue(new Promise(resolve => { release = resolve; })); const pending = call(); expect(h.refresh).not.toHaveBeenCalled(); release({ user: { id: "user-a" } }); await pending; expect(h.refresh.mock.calls).toEqual([["user-a"]]);
  });
  it("retains the userId fallback and trims the selected user identifier", async () => {
    h.auth.mockResolvedValue({ user: { id: null, userId: " user-b " } }); await call(); expect(h.refresh.mock.calls).toEqual([["user-b"]]); expect(h.accounts.mock.calls).toEqual([["user-b"]]);
  });
  it("does not use userId when an empty non-null id is selected", async () => {
    h.auth.mockResolvedValue({ user: { id: " ", userId: "user-b" } }); expect(await call()).toEqual({ error: { status: 401, msg: "http-relay token invalid" } }); expect(h.refresh).not.toHaveBeenCalled();
  });
  it("retains the original invalid-user 401 response", async () => {
    h.auth.mockResolvedValue({ user: {} }); expect(await call()).toEqual({ error: { status: 401, msg: "http-relay token invalid" } }); expect(h.accounts).not.toHaveBeenCalled();
  });
  it("preserves null-user failure without adding another authentication branch", async () => {
    h.auth.mockResolvedValue({ user: null }); await expect(call()).rejects.toBeInstanceOf(TypeError); expect(h.refresh).not.toHaveBeenCalled();
  });
  it("waits for account refresh before reading the current user's account list", async () => {
    let release; h.refresh.mockReturnValue(new Promise(resolve => { release = resolve; })); const pending = call(); await Promise.resolve(); expect(h.accounts).not.toHaveBeenCalled(); release([]); await pending; expect(h.accounts.mock.calls).toEqual([["user-a"]]);
  });
  it("retains account alias and case-insensitive trimmed provider matching", async () => {
    h.accounts.mockReturnValue([{ AccountId: " acct-1 ", provider: " POLYMARKET ", token: "synthetic-token" }]); expect(await call()).toEqual({ headers: { POLY_SIGNATURE: "synthetic-signature" } });
  });
  it("keeps nullish accountId alias precedence rather than truthy fallback", async () => {
    h.accounts.mockReturnValue([{ accountId: "", AccountId: "acct-1", provider: "Polymarket", token: "synthetic-token" }]); expect(await call()).toEqual({ error: { status: 403, msg: "pm account not found" } }); expect(h.sign).not.toHaveBeenCalled();
  });
  it("rejects missing accounts, other providers and missing tokens before time fetching", async () => {
    for (const accounts of [[], [{ accountId: "other", provider: "Polymarket", token: "token" }], [{ accountId: "acct-1", provider: "other", token: "token" }], [{ accountId: "acct-1", provider: "Polymarket", token: "" }]]) { h.accounts.mockReturnValue(accounts); expect(await call()).toEqual({ error: { status: 403, msg: "pm account not found" } }); }
    expect(h.fetch).not.toHaveBeenCalled(); expect(h.sign).not.toHaveBeenCalled();
  });
  it("uses the first matching account even if a later duplicate has a token", async () => {
    h.accounts.mockReturnValue([{ accountId: "acct-1", provider: "Polymarket", token: "" }, { accountId: "acct-1", provider: "Polymarket", token: "second" }]); expect(await call()).toEqual({ error: { status: 403, msg: "pm account not found" } });
  });
  it("passes a raw truthy account token to the signer by reference", async () => {
    const token = { synthetic: true }; h.accounts.mockReturnValue([{ accountId: "acct-1", provider: "Polymarket", token }]); await call(); expect(h.sign.mock.calls[0][0]).toBe(token);
  });
  it("uses only the upstream origin for server time with a five-second timeout", async () => {
    const f = fixture(); f.options.targetUrl = "https://pm.invalid:8443/nested/order?x=1#fragment"; await call(f); expect(h.fetch.mock.calls).toEqual([["https://pm.invalid:8443/time", { signal: h.signal }]]); expect(timeout.mock.calls).toEqual([[5000]]);
  });
  it("floors positive server time before passing it to the signer", async () => {
    await call(); expect(h.sign.mock.calls[0][4]).toBe(1700000000);
  });
  it("retains a zero override when a positive fraction is floored", async () => {
    h.fetch.mockResolvedValue({ text: async () => "0.9" }); await call(); expect(h.sign.mock.calls[0][4]).toBe(0);
  });
  it("falls back to an undefined timestamp for nonpositive or nonfinite time text", async () => {
    for (const text of ["", " ", "0", "-1", "Infinity", "NaN", "invalid"]) { h.fetch.mockResolvedValue({ text: async () => text }); await call(); expect(h.sign.mock.calls.at(-1)[4]).toBeUndefined(); }
  });
  it("uses the original timestamp fallback after time-fetch or text-read errors", async () => {
    h.fetch.mockRejectedValueOnce(new Error("network")); await call(); expect(h.sign.mock.calls[0][4]).toBeUndefined(); h.fetch.mockResolvedValueOnce({ text: async () => { throw new Error("read"); } }); await call(); expect(h.sign.mock.calls[1][4]).toBeUndefined();
  });
  it("keeps invalid target URLs within the time fallback scope", async () => {
    const f = fixture(); f.options.targetUrl = "invalid"; await call(f); expect(h.fetch).not.toHaveBeenCalled(); expect(h.sign.mock.calls[0][4]).toBeUndefined();
  });
  it("keeps timeout-construction errors within the time fallback scope", async () => {
    timeout.mockImplementation(() => { throw new Error("timeout"); }); await call(); expect(h.fetch).not.toHaveBeenCalled(); expect(h.sign.mock.calls[0][4]).toBeUndefined();
  });
  it("retains method uppercasing, trimmed path and exact body argument order", async () => {
    const f = fixture(); f.req.headers["x-pm-l2-path"] = " /order?raw=1 "; await call(f); expect(h.sign.mock.calls).toEqual([["synthetic-token", "POST", "/order?raw=1", '{"synthetic":true}', 1700000000]]);
  });
  it("defaults a falsy method to GET and only an undefined body to the empty string", async () => {
    const first = fixture(); first.options.method = ""; delete first.options.body; await call(first); expect(h.sign.mock.calls[0].slice(1, 4)).toEqual(["GET", "/order", ""]);
    const second = fixture(); second.options.body = null; await call(second); expect(h.sign.mock.calls[1][3]).toBeNull();
  });
  it("returns the exact signer header object without cloning or filtering", async () => {
    const headers = { POLY_SIGNATURE: "synthetic-signature", custom: { raw: true } }; h.sign.mockReturnValue(headers); const out = await call(); expect(out.headers).toBe(headers);
  });
  it("keeps the original missing-L2-credentials 403 response", async () => {
    for (const headers of [null, undefined, false, "", 0]) { h.sign.mockReturnValueOnce(headers); expect(await call()).toEqual({ error: { status: 403, msg: "pm L2 credentials missing in account token" } }); }
  });
  it("propagates authentication and refresh failures without rewriting errors", async () => {
    const failure = new Error("dependency"); h.auth.mockRejectedValueOnce(failure); await expect(call()).rejects.toBe(failure); h.refresh.mockRejectedValueOnce(failure); await expect(call()).rejects.toBe(failure); expect(h.sign).not.toHaveBeenCalled();
  });
  it("propagates account-list and signing errors outside the time catch scope", async () => {
    const failure = new Error("dependency"); h.accounts.mockImplementationOnce(() => { throw failure; }); await expect(call()).rejects.toBe(failure); h.sign.mockImplementationOnce(() => { throw failure; }); await expect(call()).rejects.toBe(failure);
  });
  it("retains malformed request and options failures", async () => {
    await expect(resolvePmRelayL2Headers({ headers: null }, fixture().options)).rejects.toBeInstanceOf(TypeError); await expect(resolvePmRelayL2Headers(fixture().req, undefined)).rejects.toBeInstanceOf(TypeError); expect(h.auth).not.toHaveBeenCalled();
  });
});
