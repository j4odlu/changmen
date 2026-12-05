/**
 * 请求上下文：reqId + pathname。不改写响应头，避免改变现有客户端行为。
 */

import { randomBytes } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { HttpRequest, HttpNext } from "./compose.ts";

/**
 * 同步挂载 req.reqId / req.pathname（early-return 与 pipeline 共用）。
 * @param {import("node:http").IncomingMessage & { reqId?: string, pathname?: string }} req
 */
export function seedRequestContext(req: HttpRequest): void {
  if (!req.reqId) {
    const incoming = typeof req.headers["x-request-id"] === "string"
      ? req.headers["x-request-id"].trim().slice(0, 64)
      : "";
    req.reqId = incoming || randomBytes(4).toString("hex");
  }
  if (req.pathname == null) {
    const raw = String(req.url || "/");
    const q = raw.indexOf("?");
    req.pathname = q >= 0 ? raw.slice(0, q) : raw;
  }
}

/**
 * @type {import("./compose.ts").HttpMiddleware}
 */
export async function attachContext(req: HttpRequest, res: ServerResponse, next: HttpNext): Promise<void> {
  seedRequestContext(req);
  await next();
}
