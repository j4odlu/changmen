import type { IncomingMessage, ServerResponse } from "node:http";
import type { ClientCertStatus } from "../shared/client_cert_gate.js";
import type { RequestBrowserSession } from "./request_auth.js";

export interface WebSessionRouteState extends RequestBrowserSession {
  absoluteExpiresAt?: unknown;
  idleExpiresAt?: unknown;
}
export interface SessionIdentityExpectation {
  expectedBrowserSessionId?: unknown;
  expectedLoginEpoch?: unknown;
}
export interface BrowserLoginInfo {
  token?: unknown;
  refreshToken?: unknown;
  [key: string]: unknown;
}
export type BrowserLoginResult = {
  success: 1;
  info: BrowserLoginInfo;
  code?: string;
  msg?: string;
} | {
  success: 0;
  info: unknown;
  code?: string;
  msg?: string;
};
export type BrowserSessionLogin = (
  body: unknown, clientIp: string, certificate: ClientCertStatus,
  userAgent: string, response: ServerResponse,
) => BrowserLoginResult | PromiseLike<BrowserLoginResult>;
export interface WebSessionRouteOptions {
  login?: BrowserSessionLogin;
}

export function tryWebSessionRoutes(req: IncomingMessage, res: ServerResponse, options?: WebSessionRouteOptions): Promise<boolean>;
