import type { IncomingMessage, ServerResponse } from "node:http";
import { compose } from "./compose.ts";
import type { HttpMiddleware, HttpRequest, HttpNext } from "./compose.ts";
import { attachContext, seedRequestContext } from "./context.ts";
import { withTiming } from "./timing.ts";

const context: HttpMiddleware = attachContext;
const timing: HttpMiddleware = withTiming;
const asyncTask: HttpMiddleware = async (req, _res, next) => { const id: string | undefined = req.reqId; await next(); return id; };
const syncTask: HttpMiddleware = () => 42;
const run: (req: IncomingMessage, res: ServerResponse) => Promise<void> = compose(context, timing, asyncTask, syncTask);
const seed: (req: IncomingMessage) => void = seedRequestContext;
const withContext: (req: HttpRequest) => void = seedRequestContext;
const next: HttpNext = () => Promise.resolve();
void [run, seed, withContext, next];
// @ts-expect-error Typed middleware must be callable.
compose(7);
// @ts-expect-error Context requires the native HTTP request shape.
seedRequestContext({ headers: {} });
// @ts-expect-error next returns a promise that can be awaited.
const synchronousNext: HttpNext = () => 7;
// @ts-expect-error Request IDs at typed call sites are text.
const numericId: HttpMiddleware = (req) => { req.reqId = 7; };
// @ts-expect-error The composed app resolves without exposing middleware return values.
const stringResult: (req: IncomingMessage, res: ServerResponse) => Promise<string> = compose(syncTask);
void [synchronousNext, numericId, stringResult];
