import type { IncomingMessage, ServerResponse } from "node:http";
import type * as cookieBoundary from "./browser_session.js";
import * as cookieImplementation from "./browser_session_cookie.ts";
import type * as guardBoundary from "./web_session_security.js";
import * as guardImplementation from "./web_session_guards.ts";

const cookies: typeof cookieBoundary = cookieImplementation;
const cookieTypes: typeof cookieImplementation = cookies;
const guards: typeof guardBoundary = guardImplementation;
const guardTypes: typeof guardImplementation = guards;
const readNative: (req: IncomingMessage) => string = cookieImplementation.readBrowserSessionCookie;
const writeNative: (res: ServerResponse, token: string, expiresAt: unknown) => void = cookieImplementation.setBrowserSessionCookie;
const nativeGuard: (req: IncomingMessage, session: guardBoundary.CsrfSession) => boolean = guardImplementation.validSessionCsrf;
const audit: (req: IncomingMessage) => guardBoundary.BrowserAuthAudit = guardImplementation.browserAuthAudit;
void [cookies, cookieTypes, guards, guardTypes, readNative, writeNative, nativeGuard, audit];
// @ts-expect-error Typed Cookie names are text.
cookieImplementation.readCookie(null, 7);
// @ts-expect-error Typed origin requests require HTTP headers.
guardImplementation.validAuthOrigin({});
// @ts-expect-error CSRF values are text.
const numericCsrf: number = guardImplementation.sessionCsrf({ id: "browser", jwtSessionId: "epoch" });
// @ts-expect-error Audit fields retain their text types.
const numericAudit: (req: IncomingMessage) => { clientIp: number } = guardImplementation.browserAuthAudit;
void [numericCsrf, numericAudit];
