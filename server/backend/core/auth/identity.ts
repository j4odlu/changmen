import { cookieOnlyAuth } from "@changmen/storage/auth_mode";

export interface IdentityInput {
  token?: string;
  browserSessionToken?: string;
  protocol?: string;
  audit?: object | null;
  fresh?: boolean;
}
export interface BrowserIdentitySession {
  id?: string;
  userId?: string;
  jwtSessionId?: string;
  temporary?: boolean;
  invalid?: boolean;
  revoked?: boolean;
}
export interface TokenIdentityStatus {
  code?: string;
  userId?: string;
  loginEpoch?: string;
}
export interface IdentityMigrationAudit {
  eventType: "AUTH_MIGRATION";
  result: "DENIED";
  reasonCode: "JWT_DISABLED";
}
type Awaitable<T> = T | PromiseLike<T>;
export interface IdentityDependencies {
  authResolveBrowserSession?(token: string, audit: object | null | undefined): Awaitable<BrowserIdentitySession | null | undefined>;
  authGetUserStatus(token: string, options: { fresh: boolean }): Awaitable<TokenIdentityStatus | null | undefined>;
  authorizeClientCertificate?(audit: object | null | undefined, userId: string): Awaitable<string | null | undefined>;
  recordAuthAudit?(event: IdentityMigrationAudit): unknown;
}
/** Dependency payloads are not further validated here; fields may remain absent. */
export interface CredentialIdentityResult {
  code?: string;
  userId?: string;
  sessionId?: string;
  loginEpoch?: string;
  credentialType?: "cookie" | "token";
  session?: BrowserIdentitySession;
}

/** Transport-independent credential validation. Business permissions belong to callers. */
export async function authenticateIdentity(input: IdentityInput, deps: IdentityDependencies): Promise<CredentialIdentityResult> {
  try { return await resolveIdentity(input, deps); }
  catch { return { code: "TEMPORARY_UNAVAILABLE" }; }
}

async function resolveIdentity({ token = "", browserSessionToken = "", protocol, audit, fresh = false }: IdentityInput, deps: IdentityDependencies): Promise<CredentialIdentityResult> {
  if (cookieOnlyAuth() && token) {
    // Audit the migration rejection without decoding or attributing an unverified JWT.
    try {
      void Promise.resolve(deps.recordAuthAudit?.({ ...audit, eventType: "AUTH_MIGRATION", result: "DENIED", reasonCode: "JWT_DISABLED" })).catch(() => {});
    } catch { /* best effort */ }
    return { code: "JWT_DISABLED" };
  }
  const cookieRequested = cookieOnlyAuth() || protocol === "cookie";
  if (cookieRequested && !browserSessionToken)
    return { code: "AUTH_REQUIRED" };
  const cookie = browserSessionToken && deps.authResolveBrowserSession
    ? await deps.authResolveBrowserSession(browserSessionToken, audit) : null;
  if (cookie?.temporary)
    return { code: "TEMPORARY_UNAVAILABLE" };
  const validCookie = cookie?.userId && !cookie.invalid && !cookie.revoked;
  const jwt = token ? await deps.authGetUserStatus(token, { fresh }) : null;
  if (jwt?.code === "TEMPORARY_UNAVAILABLE")
    return { code: jwt.code };
  const userId = validCookie ? cookie.userId : jwt && !jwt.code ? jwt.userId : null;
  if (userId && deps.authorizeClientCertificate) {
    const code = await deps.authorizeClientCertificate(audit, userId);
    if (code) return { code };
  }
  if (validCookie && jwt && !jwt.code
    && (cookie.userId !== jwt.userId || cookie.jwtSessionId !== jwt.loginEpoch))
    return { code: "CREDENTIAL_CONFLICT" };
  if (cookieRequested || !token && browserSessionToken) {
    if (!validCookie)
      return { code: "SESSION_REVOKED" };
    return {
      userId: cookie.userId, sessionId: cookie.id, loginEpoch: cookie.jwtSessionId,
      credentialType: "cookie", session: cookie,
    };
  }
  if (!jwt || jwt.code)
    return { code: jwt?.code || "AUTH_REQUIRED", userId: jwt?.userId };
  return { userId: jwt.userId, sessionId: jwt.loginEpoch, loginEpoch: jwt.loginEpoch, credentialType: "token" };
}
