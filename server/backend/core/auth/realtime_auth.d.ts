import type { IncomingHttpHeaders } from "node:http";
import type { PermissionProfile } from "./admin_auth.js";
import type { WebAuthRequest } from "./web_session_security.js";
import type { CredentialIdentityResult } from "./identity.ts";

/** Fields read here retain their legacy comparisons without additional normalization. */
export interface RealtimeProfile extends PermissionProfile {
  setting?: { BetTarget?: unknown; Publisher?: unknown } | null;
}
export interface RealtimeAuthSocket {
  request: WebAuthRequest;
  handshake: {
    auth?: { token?: unknown; protocol?: string } | null;
    headers: IncomingHttpHeaders;
  };
  data: { userId?: unknown };
}
export type RealtimeAuthResult = {
  user: RealtimeProfile;
  identity: CredentialIdentityResult;
  code?: never;
} | {
  code: string;
  user?: never;
  identity?: never;
};

export function authenticateRealtime(socket: RealtimeAuthSocket): Promise<RealtimeAuthResult>;
export function authorizeRealtime(socket: RealtimeAuthSocket, channel: string, operation: string, message?: string): Promise<boolean>;
