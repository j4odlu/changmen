type Awaitable<T> = T | PromiseLike<T>;

export interface AuthFailure {
  success: 0;
  code: string;
  msg: string;
  info: null;
}
export interface RequestAuthInput {
  token?: string;
  browserSessionToken?: string;
  action: string;
  protocol?: string | string[];
  audit?: object | null;
}
/** Default normalized profile shape returned by the existing backend profile cache. */
export interface AuthProfile {
  id: string;
  userName: string;
  isAdmin?: boolean;
  role?: string;
  teamId?: string | null;
  setting?: Record<string, unknown>;
}
export interface RequestTokenStatus {
  code?: string;
  userId?: string;
  loginEpoch?: string;
}
export interface RequestBrowserSession {
  id?: string;
  userId?: string;
  jwtSessionId?: string;
  temporary?: boolean;
  invalid?: boolean;
  revoked?: boolean;
}
export interface RestoredBrowserToken {
  accessToken?: string;
  temporary?: boolean;
  revoked?: boolean;
}
export interface RequestCredentialIdentity {
  code?: string;
  userId?: string;
  sessionId?: string;
  loginEpoch?: string;
  credentialType?: "cookie" | "token";
  session?: RequestBrowserSession;
}
export interface RequestAuthDependencies<TProfile> {
  authResolveBrowserSession?(token: string, audit: object | null | undefined): Awaitable<RequestBrowserSession | null | undefined>;
  authBrowserSession?(token: string, audit: object | null | undefined): Awaitable<RestoredBrowserToken | null | undefined>;
  authGetUserStatus(token: string | undefined, options?: { fresh: boolean }): Awaitable<RequestTokenStatus>;
  authorizeClientCertificate?(audit: object | null | undefined, userId: string): Awaitable<string | null | undefined>;
  recordAuthAudit?(event: { eventType: "AUTH_MIGRATION"; result: "DENIED"; reasonCode: "JWT_DISABLED" }): unknown;
  getProfileById(userId: string | undefined): TProfile | null | undefined;
  loadProfileById(userId: string | undefined): Awaitable<TProfile | null | undefined>;
}
export interface RequestAuthResult<TProfile> {
  token?: string;
  user: TProfile | null;
  userId?: string;
  failure?: AuthFailure;
  authMethod?: "cookie" | "token";
  session?: RequestBrowserSession;
  identity?: RequestCredentialIdentity;
}

export function authFailure(code: string): AuthFailure;
export function shouldAuditAccessFailure(userId: unknown, code: unknown, now?: number): boolean;
export function resolveRequestAuth<TProfile = AuthProfile>(input: RequestAuthInput, deps: RequestAuthDependencies<TProfile>): Promise<RequestAuthResult<TProfile>>;
