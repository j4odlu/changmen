import type { IncomingHttpHeaders } from "node:http";
import type { MatcherApiResponse, MatcherNext } from "./matcher-api-app.ts";

export interface MatcherTokenRequest {
  readonly headers: IncomingHttpHeaders;
}
export interface MatcherAuthRequest extends MatcherTokenRequest {
  readonly path?: string;
  readonly url?: string;
  readonly method?: string;
}
/** Result from the backend's unified authentication adapter; metadata is retained. */
export interface MatcherAuthResolution {
  readonly user?: unknown;
  readonly bypassed?: boolean;
  readonly temporary?: boolean;
  readonly session?: unknown;
  readonly [key: string]: unknown;
}
/** Host decisions stay injected; this module owns no login/session implementation. */
export interface MatcherAuthPort {
  resolveMatcherUser(req: MatcherAuthRequest, dependencies?: unknown): MatcherAuthResolution | PromiseLike<MatcherAuthResolution>;
  canAccessMatcherUi(user: unknown): boolean;
  validSessionCsrf(req: MatcherAuthRequest, session: unknown): boolean;
}
export type MatcherAuthMiddleware = (req: MatcherAuthRequest, res: MatcherApiResponse, next: MatcherNext) => Promise<unknown>;
