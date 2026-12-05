import { canAccessMatcherUi, createMatcherAuthMiddleware, getRequestToken, isMatcherAuthBypassed, isMatcherAuthed, resolveMatcherUser } from "../ui/matcher_auth.ts";
import type { MatcherRequestHandler } from "../types/matcher-api-app.ts";
import type { MatcherAuthPort, MatcherAuthRequest, MatcherAuthResolution } from "../types/matcher-access.ts";
const request: MatcherAuthRequest = { headers: { cookie: "cm_session=session" }, path: "/api/test", method: "POST" };
const token: string = getRequestToken({ headers: { token: "legacy" } });
const bypass: boolean = isMatcherAuthBypassed();
const permitted: boolean = canAccessMatcherUi({ role: "admin" });
const resolved: Promise<MatcherAuthResolution> = resolveMatcherUser(request, { keep: true });
const authed: Promise<boolean> = isMatcherAuthed(request);
const middleware: MatcherRequestHandler = createMatcherAuthMiddleware();
const port: MatcherAuthPort = { resolveMatcherUser: async () => ({ user: null }), canAccessMatcherUi: () => false, validSessionCsrf: () => false };
// @ts-expect-error Header decoding receives an HTTP header record.
getRequestToken({ headers: "token" });
// @ts-expect-error Path data follows the incoming request's string shape.
resolveMatcherUser({ headers: {}, path: 7 });
// @ts-expect-error Permission decisions are synchronous host functions.
const asyncPermission: MatcherAuthPort["canAccessMatcherUi"] = async () => false;
// @ts-expect-error CSRF decisions are synchronous host functions.
const asyncCsrf: MatcherAuthPort["validSessionCsrf"] = async () => false;
// @ts-expect-error The middleware factory exposes no bypass override.
createMatcherAuthMiddleware({ bypass: true });
void [token, bypass, permitted, resolved, authed, middleware, port, asyncPermission, asyncCsrf];
