import type { IncomingMessage, ServerResponse } from "node:http";
import type { HttpMiddleware, HttpRequest } from "./compose.ts";
import { readJsonBody, jsonResponse } from "./body.ts";
import { sendUnhandledError, catchErrors } from "./errors.ts";
import { getCorsAllowedOrigins, resolveCorsAllowOrigin, applyCorsHeaders, tryHandleCorsPreflight } from "./cors.ts";
import { applySecurityHeaders } from "./security_headers.ts";

const read: (req: IncomingMessage) => Promise<unknown> = readJsonBody;
const json: (res: ServerResponse, status: number, body: unknown) => void = jsonResponse;
const sendError: (req: HttpRequest, res: ServerResponse, err: unknown) => void = sendUnhandledError;
const errors: HttpMiddleware = catchErrors;
const origins: () => Set<string> = getCorsAllowedOrigins;
const origin: (req: IncomingMessage) => string | null = resolveCorsAllowOrigin;
const cors: (req: IncomingMessage, res: ServerResponse) => boolean = applyCorsHeaders;
const preflight: (req: IncomingMessage, res: ServerResponse) => boolean = tryHandleCorsPreflight;
const security: (req: IncomingMessage, res: ServerResponse) => void = applySecurityHeaders;
void [read, json, sendError, errors, origins, origin, cors, preflight, security];
// @ts-expect-error Parsed JSON must be narrowed before treating it as an object.
const objectOnly: (req: IncomingMessage) => Promise<Record<string, unknown>> = readJsonBody;
// @ts-expect-error Native request fields are required at typed call sites.
readJsonBody({});
// @ts-expect-error A preflight handler returns a boolean.
const status: (req: IncomingMessage, res: ServerResponse) => number = tryHandleCorsPreflight;
// @ts-expect-error Configured origins are text.
getCorsAllowedOrigins().add(7);
// @ts-expect-error Responses need a numeric HTTP status.
const textStatus: (res: ServerResponse, status: string, body: unknown) => void = jsonResponse;
void [objectOnly, status, textStatus];
