import type { IncomingMessage } from "node:http";
import type { MatcherApiResponse } from "./matcher-api-app.ts";

/** Express already parses these fields; route wiring forwards raw values to business validation. */
export interface MatcherApiRouteRequest extends IncomingMessage {
  readonly query: Readonly<Record<string, unknown>>;
  readonly params: Readonly<Record<string, unknown>>;
  readonly body?: Readonly<Record<string, unknown>> | null;
}
export type MatcherApiRouteHandler = (req: MatcherApiRouteRequest, res: MatcherApiResponse) => unknown;
export interface MatcherApiRouteRegistrar {
  get(path: string, handler: MatcherApiRouteHandler): unknown;
  post(path: string, handler: MatcherApiRouteHandler): unknown;
  delete(path: string, handler: MatcherApiRouteHandler): unknown;
}
export interface MatcherRouteError {
  readonly message?: unknown;
  readonly code?: unknown;
}
export interface MatcherDebugRow {
  readonly platform: string;
  readonly home?: unknown;
  readonly away?: unknown;
  readonly start_time?: unknown;
}
export interface MatcherDebugGroup {
  count: number;
  sample: { home: unknown; away: unknown; start_time: unknown }[];
}
