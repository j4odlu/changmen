import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ identity: vi.fn(), profile: vi.fn(), origin: vi.fn(), cookie: vi.fn(), cert: vi.fn(), db: { authGetUserStatus: vi.fn(), fetchTeams: vi.fn() } }));
vi.mock("@changmen/db", () => h.db);
vi.mock("../db/store.js", () => ({ loadProfileById: h.profile }));
vi.mock("./identity.ts", () => ({ authenticateIdentity: h.identity }));
vi.mock("./browser_session.js", () => ({ readBrowserSessionCookie: h.cookie }));
vi.mock("./web_session_security.js", () => ({ validAuthOrigin: h.origin }));
vi.mock("../shared/client_cert_gate.js", () => ({ readClientCertStatus: vi.fn(), clientCertCnFromSubject: vi.fn(), clientCertificateAudit: h.cert }));
let module, user, identity, profiles;
const socket = (token = "jwt") => ({ request: { headers: {} }, handshake: { auth: { token }, headers: {} }, data: {} });
const publish = (action, info) => JSON.stringify({ action, info });
beforeEach(async () => {
  vi.resetModules(); vi.resetAllMocks(); module = await import("./realtime_auth.js");
  user = { id: "leader", role: "leader", teamId: "team", setting: {} }; identity = { userId: "leader", sessionId: "epoch" };
  profiles = new Map([["leader", user], ["member", { id: "member", role: "user", teamId: "team" }], ["other", { id: "other", role: "user", teamId: "other-team" }]]);
  h.origin.mockReturnValue(true); h.cookie.mockReturnValue("opaque"); h.cert.mockReturnValue({ certCn: "owner" }); h.identity.mockResolvedValue(identity); h.profile.mockImplementation(async id => profiles.get(id));
  h.db.fetchTeams.mockResolvedValue([]);
  vi.spyOn(Date, "now").mockReturnValue(1_000);
});
afterEach(() => vi.restoreAllMocks());

describe("realtime authentication and reply grant behavior", () => {
  it("rejects origin before touching handshake, Cookie, certificate or DB", async () => {
    h.origin.mockReturnValue(false); const s = socket(); Object.defineProperty(s, "handshake", { get() { throw Error("unused handshake"); } });
    expect(await module.authenticateRealtime(s)).toEqual({ code: "ORIGIN_INVALID" }); expect(h.cookie).not.toHaveBeenCalled(); expect(h.identity).not.toHaveBeenCalled(); expect(h.profile).not.toHaveBeenCalled();
  });
  it("preserves raw handshake token priority and fresh identity inputs", async () => {
    const s = socket("  jwt  "), nested = {}; h.cert.mockReturnValue({ certCn: "owner", nested }); s.handshake.headers.token = "header"; s.handshake.auth.protocol = "cookie";
    const result = await module.authenticateRealtime(s); const [input, deps] = h.identity.mock.calls[0];
    expect(input).toEqual({ token: "  jwt  ", browserSessionToken: "opaque", protocol: "cookie", audit: { certCn: "owner", nested }, fresh: true }); expect(input.audit.nested).toBe(nested); expect(deps.authGetUserStatus).toBe(h.db.authGetUserStatus); expect(result.user).toBe(user); expect(result.identity).toBe(identity);
    s.handshake.auth.token = 0; await module.authenticateRealtime(s); expect(h.identity.mock.calls[1][0].token).toBe("header");
    s.handshake.auth = undefined; s.handshake.headers.token = ["a", "b"]; await module.authenticateRealtime(s); expect(h.identity.mock.calls[2][0].token).toBe("a,b");
  });
  it("forwards identity failure without profile load and reports missing profiles", async () => {
    h.identity.mockResolvedValue({ code: "SESSION_REVOKED" }); expect(await module.authenticateRealtime(socket())).toEqual({ code: "SESSION_REVOKED" }); expect(h.profile).not.toHaveBeenCalled();
    h.identity.mockResolvedValue(identity); h.profile.mockResolvedValue(null); expect(await module.authenticateRealtime(socket())).toEqual({ code: "TEMPORARY_UNAVAILABLE" });
  });
  it("propagates origin, credential, identity and profile errors without adding catch", async () => {
    const reason = Error("failure"); h.origin.mockImplementationOnce(() => { throw reason; }); await expect(module.authenticateRealtime(socket())).rejects.toBe(reason);
    const s = socket({ toString() { throw reason; } }); await expect(module.authenticateRealtime(s)).rejects.toBe(reason);
    h.identity.mockRejectedValueOnce(reason); await expect(module.authenticateRealtime(socket())).rejects.toBe(reason);
    h.profile.mockRejectedValueOnce(reason); await expect(module.authorizeRealtime(socket(), "USER:leader", "subscribe")).rejects.toBe(reason);
  });
  it("sets socket user only after authentication even when a channel is denied", async () => {
    const s = socket(); s.data.userId = "prior"; h.identity.mockResolvedValueOnce({ code: "AUTH_REQUIRED" }); expect(await module.authorizeRealtime(s, "unknown", "subscribe")).toBe(false); expect(s.data.userId).toBe("prior");
    expect(await module.authorizeRealtime(s, "unknown", "subscribe")).toBe(false); expect(s.data.userId).toBe("leader");
  });
  it("keeps server-only channels read-only and settings comparisons strict", async () => {
    for (const channel of ["Polymarket:PmSport", "Polymarket:Maintenance"]) { expect(await module.authorizeRealtime(socket(), channel, "subscribe")).toBe(true); expect(await module.authorizeRealtime(socket(), channel, "publish", "{}")).toBe(false); }
    for (const [channel, setting] of [["BetTarget", "BetTarget"], ["Publish", "Publisher"]]) for (const value of [true, 1, false, 0, "1", "true", undefined]) {
      user.setting[setting] = value; expect(await module.authorizeRealtime(socket(), channel, "subscribe")).toBe(true); expect(await module.authorizeRealtime(socket(), channel, "publish")).toBe(value === true || value === 1);
    }
  });
  it("restricts user subscriptions and trade subscriptions by exact user and role", async () => {
    expect(await module.authorizeRealtime(socket(), "USER:leader", "subscribe")).toBe(true); expect(await module.authorizeRealtime(socket(), "USER:member", "subscribe")).toBe(false);
    expect(await module.authorizeRealtime(socket(), "TRADE:leader", "subscribe")).toBe(true); expect(await module.authorizeRealtime(socket(), "TRADE:member", "subscribe")).toBe(false);
    user.role = "user"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "subscribe")).toBe(false); user.is_admin = 1; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "subscribe")).toBe(true);
  });
  it("requires an existing target and exact team membership before parsing commands", async () => {
    for (const target of ["other", "missing"]) expect(await module.authorizeRealtime(socket(), `USER:${target}`, "publish", publish("account"))).toBe(false);
    for (const action of ["account", "upload"]) expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish(action))).toBe(true);
    user.teamId = 7; profiles.get("member").teamId = "7"; expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("upload"))).toBe(false);
    user.role = "admin"; expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("upload"))).toBe(true); expect(await module.authorizeRealtime(socket(), "USER:missing", "publish", publish("upload"))).toBe(false);
  });
  it("preserves command allowlist, malformed JSON rejection and null property errors", async () => {
    for (const message of ["{", "{}", "[]", "false", publish("other")]) expect(await module.authorizeRealtime(socket(), "USER:member", "publish", message)).toBe(false);
    await expect(module.authorizeRealtime(socket(), "USER:member", "publish", "null")).rejects.toBeInstanceOf(TypeError);
    await expect(module.authorizeRealtime(socket(), "TRADE:leader", "publish", "null")).rejects.toBeInstanceOf(TypeError);
  });
  it("limits query reply destinations and message IDs while retaining empty IDs", async () => {
    for (const info of [undefined, { reply: "TRADE:other", msgId: "id" }, { reply: "TRADE:leader", msgId: 1 }, { reply: "TRADE:leader", msgId: "x".repeat(129) }]) expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("query", info))).toBe(false);
    for (const msgId of ["", "x".repeat(128)]) expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("query", { reply: "TRADE:leader", msgId }))).toBe(true);
  });
  it("consumes reply grants once and preserves them on wrong source or lost permission", async () => {
    expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("query", { reply: "TRADE:leader", msgId: "id" }))).toBe(true);
    identity.userId = "other"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"id"}')).toBe(false);
    identity.userId = "member"; user.teamId = "different"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"id"}')).toBe(false);
    user.teamId = "team"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"id"}')).toBe(true); expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"id"}')).toBe(false);
  });
  it("accepts replies before 30 seconds and rejects the exact expiry boundary", async () => {
    for (const msgId of ["before", "boundary"]) expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("query", { reply: "TRADE:leader", msgId }))).toBe(true);
    identity.userId = "member"; Date.now.mockReturnValue(30_999); expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"before"}')).toBe(true);
    Date.now.mockReturnValue(31_000); expect(await module.authorizeRealtime(socket(), "TRADE:leader", "publish", '{"msgId":"boundary"}')).toBe(false);
  });
  it("overwrites duplicate IDs with the latest target and preserves non-subscribe operations", async () => {
    profiles.set("second", { id: "second", role: "user", teamId: "team" });
    for (const target of ["member", "second"]) expect(await module.authorizeRealtime(socket(), `USER:${target}`, "custom", publish("query", { reply: "TRADE:leader", msgId: "shared" }))).toBe(true);
    identity.userId = "member"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "custom", '{"msgId":"shared"}')).toBe(false);
    identity.userId = "second"; expect(await module.authorizeRealtime(socket(), "TRADE:leader", "custom", '{"msgId":"shared"}')).toBe(true);
  });
  it("enforces capacity before duplicate overwrite and prunes expired grants on queries", async () => {
    const query = id => module.authorizeRealtime(socket(), "USER:member", "publish", publish("query", { reply: "TRADE:leader", msgId: id }));
    for (let i = 0; i < 1000; i++) expect(await query(String(i))).toBe(true);
    expect(await query("overflow")).toBe(false); expect(await query("0")).toBe(false);
    Date.now.mockReturnValue(31_000); expect(await query("after-expiry")).toBe(true);
  });
  it("lets parent-team leaders operate on descendant teams without granting access to parents or siblings", async () => {
    h.db.fetchTeams.mockResolvedValue([
      { id: "team", parent_team_id: null },
      { id: "child", parent_team_id: "team" },
      { id: "grand", parent_team_id: "child" },
      { id: "sibling", parent_team_id: null },
    ]);
    profiles.set("child", { id: "child", role: "user", teamId: "child" });
    profiles.set("grand", { id: "grand", role: "user", teamId: "grand" });
    profiles.set("sibling", { id: "sibling", role: "user", teamId: "sibling" });
    for (const target of ["member", "child", "grand"])
      expect(await module.authorizeRealtime(socket(), `USER:${target}`, "publish", publish("account"))).toBe(true);
    expect(await module.authorizeRealtime(socket(), "USER:sibling", "publish", publish("account"))).toBe(false);
    user.teamId = "child";
    expect(await module.authorizeRealtime(socket(), "USER:grand", "publish", publish("upload"))).toBe(true);
    expect(await module.authorizeRealtime(socket(), "USER:member", "publish", publish("upload"))).toBe(false);
  });
});
