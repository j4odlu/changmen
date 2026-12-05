import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ auth: vi.fn(), read: vi.fn(), authority: vi.fn(), metadata: vi.fn(), verify: vi.fn(), issue: vi.fn(), list: vi.fn(), enabled: vi.fn(), detail: vi.fn(), previous: vi.fn(), register: vi.fn(), label: vi.fn(), revoke: vi.fn() }));
vi.mock("@changmen/db", () => ({ listClientCertificates: h.list, certificateRegistryEnabled: h.enabled, getClientCertificateDetail: h.detail, getClientCertificate: h.previous, registerClientCertificate: h.register, updateClientCertificateLabel: h.label, revokeClientCertificates: h.revoke }));
vi.mock("../auth/http_identity.js", () => ({ requireHttpUser: h.auth }));
vi.mock("../http/body.ts", async original => ({ ...await original(), readJsonBody: h.read }));
vi.mock("./issuer.js", () => ({ certificateAuthorityStatus: h.authority, certificateMetadata: h.metadata, verifyManagedCertificate: h.verify, issueManagedCertificate: h.issue }));
import { tryCertificateRoutes } from "./routes.js";
const fp = "a".repeat(64), other = "b".repeat(64), issued = "c".repeat(64);
function request(path = "", method = "GET", body) { return { url: "/api/admin/certificates" + path, method, body, headers: { "x-changmen-client-fingerprint": fp, "x-changmen-client-cert": "1", "x-changmen-client-subject": "CN=synthetic" }, socket: { remoteAddress: "127.0.0.1" } }; }
async function call(req, dependencies) { const res = { setHeader: vi.fn(), writeHead: vi.fn(), end: vi.fn() }; const handled = await tryCertificateRoutes(req, res, dependencies); return { handled, req, res, status: res.writeHead.mock.calls[0]?.[0], body: res.end.mock.calls.length ? JSON.parse(res.end.mock.calls[0][0]) : undefined }; }
beforeEach(() => {
  for (const fn of Object.values(h)) fn.mockReset();
  h.auth.mockResolvedValue({ user: { id: "admin", role: "admin" } }); h.read.mockImplementation(async req => req.body);
  h.authority.mockResolvedValue({ ready: true, root: { pem: "synthetic-public-root" }, issuer: null }); h.enabled.mockReturnValue(true);
  h.list.mockResolvedValue({ users: [{ id: "owner" }], certificates: [] }); h.previous.mockResolvedValue({ user_id: "owner" });
  h.metadata.mockReturnValue({ userId: "owner", pem: "synthetic-public-pem", fingerprint: issued }); h.verify.mockResolvedValue(undefined);
  h.issue.mockResolvedValue({ fingerprint: issued, p12: "synthetic-p12", serial: "01", pem: "synthetic-public-pem" });
  h.register.mockResolvedValue({ fingerprint: issued }); h.detail.mockResolvedValue({ certificate: { pem: "synthetic-public-pem" }, audit: [] }); h.label.mockResolvedValue({ updated: true }); h.revoke.mockResolvedValue({ revoked: 1 });
});
describe("certificate route compatibility", () => {
  it("ignores unrelated paths before headers, authentication or body reads", async () => {
    const req = request(); req.url = "/api/admin/certificates-other"; const result = await call(req); expect(result.handled).toBe(false); expect(result.res.setHeader).not.toHaveBeenCalled(); expect(h.auth).not.toHaveBeenCalled(); expect(h.read).not.toHaveBeenCalled();
  });
  it.each(["GET", "POST", "HEAD", "DELETE", undefined])("keeps no-store and unified CSRF options for method %j", async method => {
    const req = request("/unknown", method, {}); req.method = method; const result = await call(req); expect(result.handled).toBe(true); expect(result.res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store"); expect(h.auth).toHaveBeenCalledWith(req, { alwaysCsrf: method !== "GET" });
  });
  it.each([401, 403, 503])("passes authentication status %s and body through before DB reads", async status => {
    const body = { code: "SYNTHETIC", error: "synthetic" }; h.auth.mockResolvedValue({ error: { status, body } }); const result = await call(request()); expect(result.status).toBe(status); expect(result.body).toEqual(body); expect(h.list).not.toHaveBeenCalled();
  });
  it.each(["user", "leader", undefined])("denies role %j before reads or issuance", async role => {
    h.auth.mockResolvedValue({ user: { id: "actor", role } }); expect((await call(request("/issue", "POST", { userId: "owner" }))).status).toBe(403); expect(h.read).not.toHaveBeenCalled(); expect(h.issue).not.toHaveBeenCalled(); expect(h.list).not.toHaveBeenCalled();
  });
  it("keeps injected authentication and DB ports without changing the public route", async () => {
    const auth = vi.fn(async () => ({ user: { id: "injected-admin", role: "admin" } })), label = vi.fn(async () => ({ updated: true })); const req = request("/label", "POST", { fingerprint: other, label: "raw label" });
    expect((await call(req, { requireHttpUser: auth, db: { updateClientCertificateLabel: label } })).status).toBe(200); expect(auth).toHaveBeenCalledWith(req, { alwaysCsrf: true }); expect(label).toHaveBeenCalledWith(other, "raw label", "injected-admin"); expect(h.auth).not.toHaveBeenCalled();
  });
  it("returns public authority material and gates readiness on the registry", async () => {
    const result = await call(request()); expect(result.body).toMatchObject({ issuerReady: true, authority: { root: { pem: "synthetic-public-root" } }, currentFingerprint: fp }); expect(h.read).not.toHaveBeenCalled();
    h.authority.mockResolvedValue({ ready: false }); h.enabled.mockClear(); expect((await call(request())).body.issuerReady).toBe(false); expect(h.enabled).not.toHaveBeenCalled();
  });
  it.each(["", "A".repeat(64), "a".repeat(63), "a".repeat(65), " a".repeat(32)])("rejects invalid detail fingerprints: %j", async value => {
    expect((await call(request("/detail?fingerprint=" + encodeURIComponent(value)))).status).toBe(400); expect(h.detail).not.toHaveBeenCalled();
  });
  it.each([null, false, 1, "raw", []])("rejects non-object request bodies before writes: %j", async body => {
    expect((await call(request("/issue", "POST", body))).status).toBe(400); expect(h.issue).not.toHaveBeenCalled(); expect(h.register).not.toHaveBeenCalled();
  });
  it("verifies a registration before the existing user-scoped write", async () => {
    const trace = []; h.metadata.mockImplementation((...args) => { trace.push(["metadata", args]); return { userId: "owner", pem: "public" }; }); h.verify.mockImplementation(async pem => { trace.push(["verify", pem]); }); h.register.mockImplementation(async (...args) => { trace.push(["register", args]); return { registered: true }; });
    const result = await call(request("/register", "POST", { pem: "raw pem", userId: "owner", label: "raw label" })); expect(result.status).toBe(200); expect(trace).toEqual([["metadata", ["raw pem", "owner", "raw label"]], ["verify", "public"], ["register", [{ userId: "owner", pem: "public" }, "admin"]]]);
  });
  it("does not register certificates that fail verification", async () => {
    h.verify.mockRejectedValue(Error("synthetic verification failure")); expect((await call(request("/register", "POST", {}))).body.error).toBe("synthetic verification failure"); expect(h.register).not.toHaveBeenCalled();
  });
  it("requires the registry and an existing user before issuing", async () => {
    h.enabled.mockReturnValue(false); expect((await call(request("/issue", "POST", { userId: "owner" }))).status).toBe(503); expect(h.list).not.toHaveBeenCalled(); h.enabled.mockReturnValue(true); h.list.mockResolvedValue({ users: [] }); expect((await call(request("/issue", "POST", { userId: "owner" }))).status).toBe(400); expect(h.issue).not.toHaveBeenCalled();
  });
  it.each([{ user_id: "another" }, null, { user_id: 1 }])("keeps replacement ownership strict before issuance: %j", async previous => {
    h.previous.mockResolvedValue(previous); expect((await call(request("/issue", "POST", { userId: "owner", replacesFingerprint: other, purpose: "RENEW" }))).status).toBe(409); expect(h.issue).not.toHaveBeenCalled();
  });
  it.each([{ replacesFingerprint: "invalid" }, { purpose: "INVALID" }, { purpose: "RENEW" }, { purpose: "REISSUE" }])("retains issuance validation: %j", async change => {
    expect((await call(request("/issue", "POST", { userId: "owner", ...change }))).status).toBe(400); expect(h.issue).not.toHaveBeenCalled();
  });
  it.each(["ISSUE", "RENEW", "REISSUE"])("keeps purpose %s, actor and generated download fields", async purpose => {
    const body = { userId: "owner", purpose, replacesFingerprint: purpose === "ISSUE" ? undefined : other, password: "synthetic-password" }; const result = await call(request("/issue", "POST", body)); expect(h.issue).toHaveBeenCalledWith(body); expect(h.register).toHaveBeenCalledWith(expect.objectContaining({ p12: "synthetic-p12", replacesFingerprint: body.replacesFingerprint }), "admin", purpose); expect(result.body).toEqual({ fingerprint: issued, p12: "synthetic-p12", fileName: "changmen-owner-01.p12" });
  });
  it.each([[], ["invalid"], Array(51).fill(other)])("rejects invalid bulk revocation before DB writes", async fingerprints => {
    expect((await call(request("/revoke-batch", "POST", { fingerprints }))).status).toBe(400); expect(h.revoke).not.toHaveBeenCalled();
  });
  it("protects the currently authenticated certificate atomically within a bulk list", async () => {
    expect((await call(request("/revoke-batch", "POST", { fingerprints: [other, fp], reason: "synthetic" }))).status).toBe(409); expect(h.revoke).not.toHaveBeenCalled();
  });
  it("forwards duplicate selection and raw reason without route-level normalization", async () => {
    const fingerprints = Object.freeze([other, other]), body = Object.freeze({ fingerprints, reason: " raw reason " }); expect((await call(request("/revoke-batch", "POST", body))).status).toBe(200); expect(h.revoke).toHaveBeenCalledWith(fingerprints, "admin", " raw reason "); expect(h.revoke.mock.calls[0][0]).toBe(fingerprints);
  });
  it.each([[Object.assign(Error("synthetic DB error"), { status: 409 }), 409, "synthetic DB error"], [Error("Command failed: synthetic openssl"), 400, "签发失败，请检查签发服务配置"]])("retains the existing error status and message mapping", async (error, status, text) => {
    h.label.mockRejectedValue(error); const result = await call(request("/label", "POST", { fingerprint: other })); expect(result.status).toBe(status); expect(result.body.error).toBe(text);
  });
  it("keeps authentication rejection outside the route operation catch", async () => {
    const failure = Error("synthetic auth failure"); h.auth.mockRejectedValue(failure); await expect(call(request())).rejects.toBe(failure); expect(h.list).not.toHaveBeenCalled();
  });
  it.each(["success", "issue failure", "register failure"])("releases the per-admin issuance lock after %s", async mode => {
    let finish; const blocked = new Promise(done => { finish = done; }); h.issue.mockReturnValueOnce(blocked); const req = request("/issue", "POST", { userId: "owner" }); const pending = call(req); for (let i = 0; i < 12; i++) await Promise.resolve(); expect(h.issue).toHaveBeenCalledOnce(); expect((await call(req)).status).toBe(429);
    if (mode === "issue failure") finish(Promise.reject(Error("synthetic issue failure"))); else { if (mode === "register failure") h.register.mockRejectedValueOnce(Error("synthetic registration failure")); finish({ fingerprint: issued, p12: "synthetic", serial: "02" }); }
    expect((await pending).status).toBe(mode === "success" ? 200 : 400); expect((await call(req)).status).toBe(200);
  });
  it("keeps the global two-admin limit and releases slots independently", async () => {
    h.auth.mockImplementation(async req => ({ user: { id: req.actor, role: "admin" } })); const releases = []; h.issue.mockImplementation(() => new Promise(done => { releases.push(done); }));
    const req = actor => ({ ...request("/issue", "POST", { userId: "owner" }), actor }); const a = call(req("a")), b = call(req("b")); for (let i = 0; i < 12; i++) await Promise.resolve(); expect(releases).toHaveLength(2); expect((await call(req("c"))).status).toBe(429); releases[0]({ fingerprint: issued, p12: "synthetic", serial: "03" }); expect((await a).status).toBe(200);
    const c = call(req("c")); for (let i = 0; i < 12; i++) await Promise.resolve(); expect(releases).toHaveLength(3); releases[1]({ fingerprint: issued, p12: "synthetic", serial: "04" }); releases[2]({ fingerprint: issued, p12: "synthetic", serial: "05" }); expect((await b).status).toBe(200); expect((await c).status).toBe(200);
  });
});
