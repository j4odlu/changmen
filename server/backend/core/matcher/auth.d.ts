import type { WebAuthRequest } from "../auth/web_session_security.js";
import type { PermissionProfile } from "../auth/admin_auth.js";
import type { RequestBrowserSession } from "../auth/request_auth.js";

export interface MatcherIdentityRequest extends WebAuthRequest {}
export interface RestoredMatcherToken {
  temporary?: boolean;
  accessToken?: unknown;
  disabled?: boolean;
  invalid?: boolean;
  revoked?: boolean;
}
export interface MatcherIdentityDependencies {
  authBrowserSession?(token: string, audit: object): RestoredMatcherToken | null | undefined | PromiseLike<RestoredMatcherToken | null | undefined>;
  getUserByToken?(token: unknown): unknown;
}
export interface MatcherIdentityHost {
  getUserByToken?(token: unknown): unknown;
}
/** Legacy host lookup values pass through unchanged; callers apply permission checks. */
export interface MatcherIdentityResult {
  user: unknown;
  bypassed: boolean;
  temporary?: boolean;
  session?: RequestBrowserSession;
}
export function resolveMatcherUser(req: MatcherIdentityRequest, dependencies?: MatcherIdentityDependencies, host?: MatcherIdentityHost): Promise<MatcherIdentityResult>;
export function canAccessMatcherUi(user: PermissionProfile | null | undefined): boolean;
export { validSessionCsrf } from "../auth/web_session_security.js";
