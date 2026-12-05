import type { IncomingMessage, ServerResponse } from "node:http";
import { tryHandleMatcherApi } from "../ui/http_bridge.ts";
import { createMatcherApiApp } from "../ui/create_matcher_api_app.ts";
function inspect(req: IncomingMessage, res: ServerResponse) {
  const handled: Promise<boolean> = tryHandleMatcherApi(req, res);
  const applicationResult: unknown = createMatcherApiApp()(req, res, () => {});
  // @ts-expect-error Request takeover completes asynchronously.
  const immediate: boolean = tryHandleMatcherApi(req, res);
  // @ts-expect-error A URL alone does not provide a complete HTTP request.
  tryHandleMatcherApi({ url: "/matcher/api" }, res);
  // @ts-expect-error A response needs the Node HTTP response/event interface.
  tryHandleMatcherApi(req, { headersSent: false });
  // @ts-expect-error No path-prefix policy override is exposed.
  tryHandleMatcherApi(req, res, { prefix: "/other" });
  void [handled, applicationResult, immediate];
}
void inspect;
