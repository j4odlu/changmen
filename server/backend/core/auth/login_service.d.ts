import type { BrowserCookieResponse } from "./browser_session.js";
import type { CertLoginCertificate } from "../shared/client_cert_gate.js";

type Awaitable<T> = T | PromiseLike<T>;
export interface LoginBody { userName?: unknown; username?: unknown; password?: unknown; }
export interface LoginCertificate extends CertLoginCertificate { fingerprint?: string; }
export interface LoginProfile { id: string; userName: string; }
export interface LoginAudit { clientIp: string; certCn: string; certFingerprint: string; userAgent: string; }
export interface LoginAuditEvent {
  userName: string;
  clientIp: string;
  userAgent: string;
  certCn?: string;
  certFingerprint?: string;
  eventType: "LOGIN";
  result: "DENIED";
  reasonCode: "RATE_LIMITED" | "CERT_BIND_FAILED";
}
export interface LoginCertificateBinding { revoked_at?: unknown; expires_at?: unknown; }
export interface LoginTransactionOptions {
  browserSession: boolean;
  validateProfile(profile: LoginProfile): Promise<void>;
}
/** Optional fields model both existing transaction failures and committed identities. */
export interface LoginTransactionResult {
  error?: string;
  message?: string;
  accessToken?: string;
  browserAccessToken?: string;
  refreshToken?: string;
  userId?: string;
  email?: string;
  browserSession?: { token: string; absoluteExpiresAt?: unknown } | null;
}
export interface LoginCommittedIdentity extends LoginTransactionResult { userId: string; email: string; }
export interface LoginProfileSeed {
  id: string; user_name: string; accounts: unknown[];
  betting_config: object; collect_config: object; preferences: object;
  created_at: number; updated_at: number;
}
export interface LoginDatabasePort {
  isAuthConfigured(): boolean;
  recordAuthAudit(event: LoginAuditEvent): unknown;
  certificateRegistryEnabled?(): boolean;
  getClientCertificate(fingerprint: string): Awaitable<LoginCertificateBinding | null | undefined>;
  authorizeClientCertificate(audit: LoginAudit, userId: string): Awaitable<string | null | undefined>;
  authSignIn(userName: string, password: string, audit: LoginAudit, options: LoginTransactionOptions): Awaitable<LoginTransactionResult | null | undefined>;
  insertProfile(userId: string, seed: LoginProfileSeed): Awaitable<unknown>;
}
export interface LoginDependencies {
  db: LoginDatabasePort;
  loadProfileById(userId: string): Awaitable<LoginProfile | null | undefined>;
  assertProfileActive(userId: string): Awaitable<unknown>;
  touchUserPresence(userId: string): unknown;
  recordUserLastLogin(userId: string, clientIp: string): Awaitable<unknown>;
}
export interface LoginInfo {
  token?: string;
  refreshToken?: string;
  sessionMode: "cookie" | "legacy";
  userName: string;
  ID: string;
}
export interface LoginSuccess { success: 1; msg: string; info: LoginInfo | null; }
export interface LoginFailure { success: 0; msg: string; info: unknown; code?: string; }
export type LoginResult = LoginSuccess | LoginFailure;
export function login(body: LoginBody, dependencies: LoginDependencies, clientIp?: string, cert?: LoginCertificate | null, userAgent?: string, response?: BrowserCookieResponse): Promise<LoginResult>;
