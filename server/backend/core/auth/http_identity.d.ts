import type { IncomingMessage } from "node:http";
import type { WebAuthRequest } from "./web_session_security.js";
import type { AuthProfile, RequestAuthDependencies, RequestCredentialIdentity } from "./request_auth.js";

export interface HttpIdentityRequest extends WebAuthRequest {
  method?: string;
}
export interface HttpIdentityOptions {
  alwaysCsrf?: boolean;
}
export type HttpIdentityDependencies = Partial<RequestAuthDependencies<AuthProfile>>;
export interface HttpIdentityFailure {
  status: 401 | 403 | 503;
  body: { error: string; code: string };
}
export type HttpIdentityResult = {
  user: AuthProfile | null;
  identity: RequestCredentialIdentity | undefined;
  error?: never;
} | {
  error: HttpIdentityFailure;
  user?: never;
  identity?: never;
};

export function readAccessToken(req: Pick<IncomingMessage, "headers">): string;
export function requireHttpUser(req: HttpIdentityRequest, options?: HttpIdentityOptions, dependencies?: HttpIdentityDependencies): Promise<HttpIdentityResult>;
