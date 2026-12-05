import { registerMatcherApiRoutes } from "../ui/api_routes.ts";
import { createMatcherApiApp } from "../ui/create_matcher_api_app.ts";
import type { MatcherApiRouteRegistrar, MatcherApiRouteRequest } from "../types/matcher-api-routes.ts";
import type { MatcherApiResponse } from "../types/matcher-api-app.ts";
const app = createMatcherApiApp();
const registered: void = registerMatcherApiRoutes(app);
const registrar: MatcherApiRouteRegistrar = app;
function inspect(req: MatcherApiRouteRequest, res: MatcherApiResponse) {
  const raw: unknown = req.query.sourceMatchId;
  const rawBody: unknown = req.body?.reversed;
  res.status(400).json({ error: "existing" });
  // @ts-expect-error Parsed query values still require business validation.
  const id: number = req.query.sourceMatchId;
  void [raw, rawBody, id];
}
// @ts-expect-error Registration needs all existing HTTP verbs.
registerMatcherApiRoutes({ get() {}, post() {} });
// @ts-expect-error HTTP handlers are functions.
app.post("/api/test", "handler");
// @ts-expect-error Route names are string paths.
app.delete(7, () => {});
void [registered, registrar, inspect];
