import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createMatcherApiApp } from "../ui/create_matcher_api_app.ts";
import type { MatcherApiApplication, MatcherErrorHandler, MatcherRequestHandler } from "../types/matcher-api-app.ts";
const app: MatcherApiApplication = createMatcherApiApp();
const server = createServer(app);
const parser: MatcherRequestHandler = (_req, _res, next) => next();
const errorHandler: MatcherErrorHandler = (error, _req, res, _next) => res.status(500).json({ error });
const same: MatcherApiApplication = app.use(parser).use(errorHandler);
function inspect(req: IncomingMessage, res: ServerResponse) {
  app(req, res);
  app(req, res, () => {});
  // @ts-expect-error The application requires the Node HTTP request interface.
  app({ url: "/api" }, res);
}
// @ts-expect-error Factory configuration is owned by existing runtime ports and environment.
createMatcherApiApp({ skipAuth: true });
// @ts-expect-error Application assembly accepts middleware functions.
app.use("skip-auth");
void [server, same, inspect];
