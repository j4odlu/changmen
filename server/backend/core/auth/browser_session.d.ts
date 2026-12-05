import type { IncomingHttpHeaders, ServerResponse } from "node:http";

export interface BrowserCookieRequest {
  headers?: Pick<IncomingHttpHeaders, "cookie"> | null;
}
export type BrowserCookieResponse = Pick<ServerResponse, "setHeader">;

export function browserSessionEnabled(): boolean;
export function browserSessionCookieName(): string;
export function readCookie(req: BrowserCookieRequest | null | undefined, name: string): string;
export function readBrowserSessionCookie(req?: BrowserCookieRequest | null): string;
export function setBrowserSessionCookie(res: BrowserCookieResponse, token: string, expiresAt: unknown): void;
export function clearBrowserSessionCookie(res: BrowserCookieResponse): void;
