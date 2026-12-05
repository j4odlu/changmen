/// <reference path="../types/express-api-app.d.ts" />
import type { IncomingMessage } from "node:http";
import type { MatcherApiApplication, MatcherApiResponse, MatcherNext } from "../types/matcher-api-app.ts";
import { createRequire } from "node:module";
import { isMatcherStoreReady } from "@changmen/db";
import express from "express";
import { isMatcherSkipAuthEnabled } from "../lib/config.ts";
import { registerMatcherApiRoutes } from "./api_routes.ts";
import { createMatcherAuthMiddleware } from "./matcher_auth.ts";
import "../lib/env.ts";

const require = createRequire(import.meta.url);
let cachedApp: MatcherApiApplication | null = null;

function assertIconvLite(): void {
  try {
    require.resolve("iconv-lite/encodings");
  }
  catch (err) {
    console.error(
      "[matcher] 依赖不完整（iconv-lite），POST API 不可用。请在 changmen/server/match/matcher 执行: npm install",
    );
    console.error("[matcher]", (err as { message?: unknown }).message);
    throw err;
  }
}

export function createMatcherApiApp(): MatcherApiApplication {
  if (cachedApp)
    return cachedApp;

  assertIconvLite();

  if (!isMatcherStoreReady()) {
    console.warn("[matcher] 数据库未配置，/matcher/api 将不可用");
  }
  else if (isMatcherSkipAuthEnabled()) {
    console.warn("[matcher] MATCHER_SKIP_AUTH=1：/matcher/api 鉴权已跳过（非 production）");
  }

  const app = express();
  app.use(express.json());
  app.use(createMatcherAuthMiddleware());
  if (isMatcherStoreReady())
    registerMatcherApiRoutes(app);
  app.use((err: unknown, req: IncomingMessage, res: MatcherApiResponse, _next: MatcherNext) => {
    console.error("[matcher] request error:", (err as { message?: unknown }).message);
    if (!res.headersSent) {
      res.status(500).json({ ok: false, error: (err as { message?: unknown }).message });
    }
  });

  cachedApp = app;
  return app;
}
