import assert from "node:assert/strict";
import crypto from "node:crypto";
import { beforeEach, afterEach, it, vi } from "vitest";
const h = vi.hoisted(() => ({ pool: null, query: vi.fn(), connect: vi.fn(), release: vi.fn() }));
vi.mock("./rds/common.js", () => ({ getPgPool: () => h.pool }));
import * as sessions from "./rds/auth_session_store.js";
import * as certificates from "./rds/client_certificate_store.js";
const id = "11111111-1111-4111-8111-111111111111", secret = "s".repeat(40), token = `bs1.${id}.${secret}`, fingerprint = "a".repeat(64), at = 1_800_000_000_000;
const session = () => ({ id, user_id: "owner", jwt_session_id: "session", secret_hash: crypto.createHash("sha256").update(secret).digest("hex"), cert_cn: "owner", last_seen_at: at, absolute_expires_at: 253402300799000, idle_expires_at: 253402300799000 });
beforeEach(() => { vi.clearAllMocks(); h.query.mockReset().mockResolvedValue({ rows: [], rowCount: 1 }); h.connect.mockReset().mockResolvedValue({ query: h.query, release: h.release }); h.pool = { query: h.query, connect: h.connect }; vi.stubEnv("CLIENT_CERT_REGISTRY_ENABLED", "0"); vi.spyOn(Date, "now").mockReturnValue(at); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it("keeps malformed token guards and refresh-token syntax", async () => {
  assert.equal(await sessions.getBrowserSession("bad"), null); assert.deepEqual(await sessions.rotateOpaqueRefreshToken("bad"), { invalid: true }); assert.equal(sessions.isOpaqueRefreshToken(`rt1.${id}.${secret}`), true); assert.equal(sessions.isOpaqueRefreshToken(`rt1.${id}.short`), false); assert.equal(h.query.mock.calls.length, 0);
});
it("does not create a browser session when the active login no longer matches", async () => {
  h.query.mockResolvedValue({ rows: [{ sid: "newer-session" }] }); assert.equal(await sessions.createBrowserSession("owner", "old-session"), null); assert.deepEqual(h.query.mock.calls.map(c => c[0]), ["BEGIN", "SELECT metadata->>'active_session_id' AS sid FROM users WHERE id = $1 FOR UPDATE", "ROLLBACK"]); assert.equal(h.release.mock.calls.length, 1);
});
it("keeps externally owned transaction boundaries and failure identity", async () => {
  const client = { query: h.query, release: h.release }; const result = await sessions.createBrowserSession("owner", "session", {}, client);
  assert.match(result.token, /^bs1\./); assert.equal(h.query.mock.calls.length, 2); assert.match(h.query.mock.calls[0][0], /^UPDATE auth_sessions/); assert.equal(h.release.mock.calls.length, 0);
  const marker = Error("insert failure"); h.query.mockRejectedValue(marker); await assert.rejects(sessions.createBrowserSession("owner", "session", {}, client), e => e === marker); assert.equal(h.release.mock.calls.length, 0);
});
it("keeps an unavailable pool ahead of external transaction use", async () => {
  h.pool = null; const client = { query: h.query }; assert.equal(await sessions.createBrowserSession("owner", "session", {}, client), null); assert.equal(await sessions.issueOpaqueRefreshToken("owner", "session", {}, client), null); assert.equal(h.query.mock.calls.length, 0);
});
it("preserves successful browser session projection without unnecessary touch", async () => {
  h.query.mockResolvedValue({ rows: [session()], rowCount: 1 }); const result = await sessions.getBrowserSession(token, { certCn: "OWNER" }); assert.equal(result.userId, "owner"); assert.equal(result.jwtSessionId, "session"); assert.equal(h.query.mock.calls.length, 1);
});
it("keeps revoked and certificate mismatch results distinct", async () => {
  h.query.mockResolvedValue({ rows: [{ ...session(), revoked_at: 1, revoke_reason: "NEW_LOGIN" }] }); assert.deepEqual(await sessions.getBrowserSession(token, { certCn: "owner" }), { revoked: true, userId: "owner", reasonCode: "NEW_LOGIN" });
  h.query.mockResolvedValue({ rows: [session()] }); assert.equal((await sessions.getBrowserSession(token, { certCn: "other" })).reasonCode, "CERT_MISMATCH");
});
it("does not return a valid session if it is revoked during touch", async () => {
  h.query.mockResolvedValueOnce({ rows: [{ ...session(), last_seen_at: at - 60000 }] }).mockResolvedValueOnce({ rows: [], rowCount: 0 }); assert.equal((await sessions.getBrowserSession(token, { certCn: "owner" })).revoked, true); assert.match(h.query.mock.calls[1][0], /revoked_at IS NULL RETURNING id/);
});
it("keeps temporary failures distinct from invalid tokens", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {}); h.pool = null; assert.deepEqual(await sessions.getBrowserSession(token), { temporary: true }); h.pool = { query: h.query, connect: h.connect }; h.query.mockRejectedValue(Error("offline")); assert.deepEqual(await sessions.getBrowserSession(token), { temporary: true });
});
it("preserves revocation parameters and rowCount result", async () => {
  assert.equal(await sessions.revokeBrowserSession(token, " LOGOUT "), true); const [sql, args] = h.query.mock.calls[0]; assert.match(sql, /secret_hash = \$4/); assert.deepEqual(args, [id, at, "LOGOUT", crypto.createHash("sha256").update(secret).digest("hex")]);
});
it("keeps certificate registration owner lock and audit inside one transaction", async () => {
  h.query.mockImplementation(async sql => ({ rows: sql.startsWith("SELECT id FROM users") ? [{ id: "owner" }] : sql.startsWith("SELECT user_id") ? [{ user_id: "owner" }] : sql.includes("RETURNING fingerprint") ? [{ fingerprint }] : [] })); const data = { fingerprint, userId: "owner", replacesFingerprint: "old", serial: "s", cn: "owner", pem: "synthetic", expiresAt: at + 1, notBefore: at };
  assert.deepEqual(await certificates.registerClientCertificate(data, "admin"), { fingerprint }); const calls = h.query.mock.calls; assert.equal(calls[0][0], "BEGIN"); assert.match(calls[1][0], /FOR SHARE/); assert.match(calls[2][0], /FOR UPDATE/); assert.match(calls[4][0], /INSERT INTO client_certificate_audit/); assert.equal(calls.at(-1)[0], "COMMIT"); assert.equal(h.release.mock.calls.length, 1);
});
it("rejects certificate replacement ownership changes before insertion", async () => {
  h.query.mockResolvedValue({ rows: [{ user_id: "other" }] }); await assert.rejects(certificates.registerClientCertificate({ userId: "owner", replacesFingerprint: "old" }, "admin"), e => e.status === 409); assert.equal(h.query.mock.calls.some(c => c[0].includes("INSERT")), false); assert.equal(h.query.mock.calls.at(-1)[0], "ROLLBACK");
});
it("keeps label trimming and skips audit when unchanged", async () => {
  h.query.mockResolvedValue({ rows: [{ user_id: "owner", label: "same" }] }); assert.deepEqual(await certificates.updateClientCertificateLabel(fingerprint, " same ", "admin"), { updated: true }); assert.equal(h.query.mock.calls.some(c => c[0].includes("INSERT INTO client_certificate_audit")), false); assert.deepEqual(h.query.mock.calls[2][1], [fingerprint, "same"]);
});
it("keeps revocation dedupe, immutable owner scope and session-family updates", async () => {
  h.query.mockResolvedValue({ rows: [{ fingerprint, user_id: "owner", subject_cn: "owner", revoked_at: null }] }); const result = await certificates.revokeClientCertificates([fingerprint, fingerprint], "admin", " reason "); assert.deepEqual(result, { revoked: 1, unchanged: 0 }); assert.deepEqual(h.query.mock.calls[1][1], [[fingerprint]]); assert(h.query.mock.calls.some(c => c[0].includes("UPDATE auth_sessions"))); assert(h.query.mock.calls.some(c => c[0].includes("UPDATE auth_refresh_tokens"))); assert.equal(h.query.mock.calls.at(-1)[0], "COMMIT");
});
it("keeps registered revocation from falling back to legacy CN", async () => {
  vi.stubEnv("CLIENT_CERT_REGISTRY_ENABLED", "1"); vi.stubEnv("CLIENT_CERT_LEGACY_ENABLED", "1"); h.query.mockResolvedValue({ rows: [{ user_id: "owner", revoked_at: 1, expires_at: at + 1000 }] }); assert.equal(await certificates.authorizeClientCertificate({ certFingerprint: fingerprint, certCn: "owner" }, "owner"), "CERT_BIND_FAILED"); assert.equal(h.query.mock.calls.length, 1);
});
it("preserves validation before certificate connection acquisition", async () => {
  await assert.rejects(certificates.updateClientCertificateLabel(fingerprint, "x".repeat(81), "admin"), e => e.status === 400); await assert.rejects(certificates.revokeClientCertificates(["bad"], "admin", "reason"), e => e.status === 400); assert.equal(h.connect.mock.calls.length, 0);
});
