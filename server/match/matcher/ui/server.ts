/// <reference path="../types/db-ui-server.d.ts" />
/// <reference path="../types/express-api-app.d.ts" />
import type { IncomingMessage } from "node:http";
import type { MatcherApiResponse, MatcherNext } from "../types/matcher-api-app.ts";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initDatabaseUrl, isMatcherStoreReady } from "@changmen/db";
import express from "express";
import { isMatcherSkipAuthEnabled, MATCHER_UI_PORT } from "../lib/config.ts";
import { registerMatcherApiRoutes } from "./api_routes.ts";
import { createMatcherAuthMiddleware } from "./matcher_auth.ts";
import "../lib/env.ts";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

await initDatabaseUrl();

const PORT = MATCHER_UI_PORT;
if (!isMatcherStoreReady()) {
  console.warn("[matcher] 数据库未配置，API 将不可用");
}

try {
  require.resolve("iconv-lite/encodings");
}
catch (err) {
  console.error(
    "[matcher] 依赖不完整（iconv-lite），POST API 不可用。请在 changmen/server/match/matcher 执行: npm install",
  );
  console.error("[matcher]", (err as { message?: unknown }).message);
  process.exit(1);
}

const app = express();
app.use(express.json());
app.use(createMatcherAuthMiddleware());
if (isMatcherStoreReady())
  registerMatcherApiRoutes(app);
/** 场馆 / 游戏图标：复用主站 public/assets（standalone :4567 也需可访问） */
const venueIconDir = path.join(__dirname, "../../../../client/web/public/assets/venue");
const gameIconDir = path.join(__dirname, "../../../../client/web/public/assets/games");
app.use("/assets/venue", express.static(venueIconDir));
app.use("/assets/games", express.static(gameIconDir));
app.use(express.static(path.join(__dirname, "public")));

app.use((err: unknown, req: IncomingMessage, res: MatcherApiResponse, _next: MatcherNext) => {
  console.error("[matcher] request error:", (err as { message?: unknown }).message);
  if (!res.headersSent) {
    res.status(500).json({ ok: false, error: (err as { message?: unknown }).message });
  }
});

app.listen(PORT, () => {
  console.log(`[matcher] http://localhost:${PORT}`);
  console.log(`[matcher] debug: http://localhost:${PORT}/api/debug`);
  if (isMatcherSkipAuthEnabled()) {
    console.warn("[matcher] MATCHER_SKIP_AUTH=1：API 鉴权已跳过（非 production 且显式开启）");
  }
});
