import type { IncomingMessage, ServerResponse } from "node:http";
import type { MatcherApiRouteRegistrar } from "./matcher-api-routes.ts";

/** Structural HTTP boundary for the existing Express assembly; no new middleware policy. */
export type MatcherNext = (error?: unknown) => void;
export interface MatcherApiResponse extends ServerResponse {
  status(code: number): this;
  json(body: unknown): this;
}
export type MatcherRequestHandler = (req: IncomingMessage, res: MatcherApiResponse, next: MatcherNext) => unknown;
export type MatcherErrorHandler = (error: unknown, req: IncomingMessage, res: MatcherApiResponse, next: MatcherNext) => unknown;
export interface MatcherApiApplication extends MatcherApiRouteRegistrar {
  (req: IncomingMessage, res: ServerResponse, next?: MatcherNext): unknown;
  use(handler: MatcherRequestHandler | MatcherErrorHandler): this;
  use(path: string, handler: MatcherRequestHandler): this;
  listen(port: number, callback: () => void): import("node:http").Server;
}
