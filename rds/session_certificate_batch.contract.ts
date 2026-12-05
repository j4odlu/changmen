import { createBrowserSession, getBrowserSession, isOpaqueRefreshToken, issueOpaqueRefreshToken } from "./rds/auth_session_store.js";
import { authorizeClientCertificate, updateClientCertificateLabel, registerClientCertificate } from "./rds/client_certificate_store.js";
const opaque: boolean = isOpaqueRefreshToken("synthetic");
const session = getBrowserSession("synthetic", { certFingerprint: "a".repeat(64), certCn: "owner" });
const created = createBrowserSession("owner", "session", {}, { query: async () => ({ rows: [] }) });
const refresh = issueOpaqueRefreshToken("owner", "session");
const authorized: Promise<"CERT_BIND_FAILED" | null> = authorizeClientCertificate({ certFingerprint: "a".repeat(64) }, "owner");
void [opaque, session, created, refresh, authorized, updateClientCertificateLabel("fp", "label", "actor")];
// @ts-expect-error certificate fingerprint context is textual
getBrowserSession("synthetic", { certFingerprint: 123 });
// @ts-expect-error registration requires certificate fingerprint and owner
registerClientCertificate({}, "actor");
// @ts-expect-error token classification is synchronous boolean
const asyncOpaque: Promise<boolean> = isOpaqueRefreshToken("synthetic");
void asyncOpaque;
