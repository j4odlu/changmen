import type { IncomingMessage, ServerResponse } from "node:http";
import type * as boundary from "./web_session_routes.js";
import * as implementation from "./browser_session_routes.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const native: (req: IncomingMessage, res: ServerResponse) => Promise<boolean> = implementation.tryWebSessionRoutes;
const login: boundary.BrowserSessionLogin = async (body, _ip, _certificate, _agent, _response) => ({ success: 1, info: { ID: "owner", submitted: body } });
const uncertainty: boundary.BrowserLoginResult = { success: 0, info: null, code: "LOGIN_RESULT_UNCERTAIN" };
const options: boundary.WebSessionRouteOptions = { login };
void [entry, reverse, native, uncertainty, options];
// @ts-expect-error The login dependency remains a callable use case.
const invalidOptions: boundary.WebSessionRouteOptions = { login: "login" };
// @ts-expect-error Typed success envelopes contain an info object.
const missingInfo: boundary.BrowserLoginResult = { success: 1, info: null };
// @ts-expect-error Native routing remains asynchronous.
const synchronous: (req: IncomingMessage, res: ServerResponse) => boolean = implementation.tryWebSessionRoutes;
// @ts-expect-error Unknown JSON request bodies are not silently validated by these types.
const unsafeLogin: boundary.BrowserSessionLogin = async (body: { userName: string }) => ({ success: 0, info: body });
void [invalidOptions, missingInfo, synchronous, unsafeLogin];
