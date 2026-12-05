import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ auth: vi.fn(), accounts: vi.fn(), json: vi.fn(), status: vi.fn() }));
vi.mock("./http_identity.js", () => ({ requireHttpUser: h.auth }));
vi.mock("../db/store.js", () => ({ loadAccountsForUserStrict: h.accounts }));
vi.mock("../http/body.ts", () => ({ jsonResponse: h.json }));
vi.mock("@changmen/db", () => ({ authGetUserStatus: h.status }));
import { tryPmWalletIdentity } from "./pm_wallet_identity.js";
let req, res, auth;
const address = "0x" + "AB".repeat(20), row = config => ({ accountId: "7", provider: "Polymarket", token: JSON.stringify(config) });
beforeEach(() => { vi.resetAllMocks(); req = { url: "/auth/pm-wallet-identity", method: "GET", headers: {} }; res = { setHeader: vi.fn() }; auth = { user: { id: "owner" }, identity: { loginEpoch: "epoch" } }; h.auth.mockResolvedValue(auth); h.accounts.mockResolvedValue([]); });
afterEach(() => vi.restoreAllMocks());

describe("PM wallet identity route behavior", () => {
  it("matches the exact path before headers or authentication and preserves query stripping", async () => {
    for (const url of [undefined, "", "/auth/pm-wallet-identity/", "/AUTH/pm-wallet-identity", "/auth/session"]) expect(await tryPmWalletIdentity({ ...req, url }, res)).toBe(false);
    expect(res.setHeader).not.toHaveBeenCalled(); expect(h.auth).not.toHaveBeenCalled(); req.url += "?query=1"; expect(await tryPmWalletIdentity(req, res)).toBe(true);
  });
  it("sets no-store before exact GET checks and rejects HEAD without authenticating", async () => {
    for (const method of ["HEAD", "POST", "get", undefined]) { await tryPmWalletIdentity({ ...req, method }, res); expect(h.json).toHaveBeenLastCalledWith(res, 405, { code: "METHOD_NOT_ALLOWED" }); }
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store"); expect(res.setHeader.mock.invocationCallOrder[0]).toBeLessThan(h.json.mock.invocationCallOrder[0]); expect(h.auth).not.toHaveBeenCalled();
  });
  it("forwards the request and injects a fresh user-status lookup without changing authentication", async () => {
    await tryPmWalletIdentity(req, res); const [incoming, options, deps] = h.auth.mock.calls[0]; expect(incoming).toBe(req); expect(options).toEqual({}); expect(Object.keys(deps)).toEqual(["authGetUserStatus"]);
    const status = { userId: "owner" }; h.status.mockResolvedValue(status); expect(await deps.authGetUserStatus("opaque")).toBe(status); expect(h.status).toHaveBeenCalledWith("opaque", { fresh: true });
    expect(h.accounts).toHaveBeenCalledWith("owner");
  });
  it("keeps authentication failure payload references and missing-epoch short circuit", async () => {
    const body = { code: "SESSION_REVOKED" }; h.auth.mockResolvedValue({ error: { status: 401, body } }); await tryPmWalletIdentity(req, res); expect(h.json.mock.calls[0][2]).toBe(body);
    for (const identity of [undefined, null, {}, { loginEpoch: "" }, { loginEpoch: 0 }]) { h.auth.mockResolvedValue({ user: { id: "owner" }, identity }); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 401, { code: "AUTH_REQUIRED" }); } expect(h.accounts).not.toHaveBeenCalled();
  });
  it("filters providers before parsing tokens and returns only public binding fields", async () => {
    const untouched = { provider: "PredictFun", get token() { throw Error("must not parse non-PM row"); } }, records = [row({ walletAddress: address, privateKey: "fixture-private", apiCreds: { secret: "fixture-secret" } }), untouched, { ...row({ address }), provider: " PM " }];
    h.accounts.mockResolvedValue(records); await tryPmWalletIdentity(req, res); const payload = h.json.mock.calls[0][2]; expect(payload).toEqual({ userId: "owner", loginEpoch: "epoch", accounts: [{ accountId: 7, walletAddress: address.toLowerCase() }, { accountId: 7, walletAddress: address.toLowerCase() }] });
    expect(JSON.stringify(payload)).not.toContain("fixture-private"); expect(JSON.stringify(payload)).not.toContain("fixture-secret"); expect(records[0].token).toContain("fixture-private");
  });
  it("preserves truthy address priority, lowercasing and exact untrimmed address validation", async () => {
    const configs = [{ walletAddress: address }, { address }, { walletAddress: "invalid", address }, { walletAddress: "", address }, { walletAddress: 0, address }, { walletAddress: " " + address }, { walletAddress: "0x" + "a".repeat(39) }, { walletAddress: "0x" + "g".repeat(40) }];
    h.accounts.mockResolvedValue(configs.map(row)); await tryPmWalletIdentity(req, res); expect(h.json.mock.calls[0][2].accounts.map(item => item.walletAddress)).toEqual([address.toLowerCase(), address.toLowerCase(), "", address.toLowerCase(), address.toLowerCase(), "", "", ""]);
  });
  it("keeps malformed JSON as an empty address but null config as a whole-request failure", async () => {
    for (const token of ["{", "", undefined, "false", "42", '"primitive"', "[]"]) { h.accounts.mockResolvedValue([{ provider: "pm", accountId: 1, token }]); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 200, { userId: "owner", loginEpoch: "epoch", accounts: [{ accountId: 1, walletAddress: "" }] }); }
    h.accounts.mockResolvedValue([row({ address }), { provider: "pm", accountId: 2, token: "null" }]); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 503, { code: "TEMPORARY_UNAVAILABLE" });
  });
  it("preserves account ID Number conversion including duplicates, NaN and Infinity", async () => {
    const ids = ["7", 7, "", null, "bad", "Infinity"]; h.accounts.mockResolvedValue(ids.map(accountId => ({ ...row({}), accountId }))); await tryPmWalletIdentity(req, res); expect(h.json.mock.calls[0][2].accounts.map(item => item.accountId)).toEqual([7, 7, 0, 0, NaN, Infinity]);
  });
  it("catches row, profile and account failures while leaving authentication failures outside catch", async () => {
    const reason = Error("failure"); h.auth.mockRejectedValueOnce(reason); await expect(tryPmWalletIdentity(req, res)).rejects.toBe(reason); expect(h.accounts).not.toHaveBeenCalled();
    h.accounts.mockRejectedValueOnce(reason); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 503, { code: "TEMPORARY_UNAVAILABLE" });
    for (const rows of [null, [null], [{ ...row({}), get accountId() { throw reason; } }], [{ ...row({}), provider: { toString() { throw reason; } } }]]) { h.accounts.mockResolvedValue(rows); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 503, { code: "TEMPORARY_UNAVAILABLE" }); }
    h.auth.mockResolvedValue({ user: null, identity: { loginEpoch: "epoch" } }); h.accounts.mockClear(); await tryPmWalletIdentity(req, res); expect(h.accounts).not.toHaveBeenCalled(); expect(h.json).toHaveBeenLastCalledWith(res, 503, { code: "TEMPORARY_UNAVAILABLE" });
  });
  it("retains response failure catch boundaries and header failure propagation", async () => {
    const reason = Error("response"); h.json.mockImplementationOnce(() => { throw reason; }); await tryPmWalletIdentity(req, res); expect(h.json).toHaveBeenLastCalledWith(res, 503, { code: "TEMPORARY_UNAVAILABLE" });
    h.auth.mockResolvedValue({ error: { status: 401, body: {} } }); h.json.mockImplementationOnce(() => { throw reason; }); await expect(tryPmWalletIdentity(req, res)).rejects.toBe(reason);
    res.setHeader.mockImplementation(() => { throw reason; }); await expect(tryPmWalletIdentity(req, res)).rejects.toBe(reason);
  });
  it("awaits strict account reading and does not publish an early empty binding list", async () => {
    let release; h.accounts.mockReturnValue(new Promise(resolve => { release = resolve; })); let settled = false; const pending = tryPmWalletIdentity(req, res).then(value => { settled = true; return value; });
    await Promise.resolve(); expect(settled).toBe(false); expect(h.json).not.toHaveBeenCalled(); release([row({ address })]); expect(await pending).toBe(true); expect(h.json.mock.calls[0][2].accounts).toEqual([{ accountId: 7, walletAddress: address.toLowerCase() }]);
  });
});
