import type { IncomingHttpHeaders } from "node:http";

export interface WebAuthRequest {
  headers: IncomingHttpHeaders;
  socket?: { remoteAddress?: string } | null;
}
export interface CsrfSession {
  id?: unknown;
  jwtSessionId?: unknown;
}
export interface BrowserAuthAudit {
  clientIp: string;
  userAgent: string;
}

export function webCookieEnabled(): boolean;
export function validAuthOrigin(req: WebAuthRequest): boolean;
export function sessionCsrf(session: CsrfSession): string;
export function validSessionCsrf(req: WebAuthRequest, session: CsrfSession): boolean;
export function browserAuthAudit(req: WebAuthRequest): BrowserAuthAudit;
