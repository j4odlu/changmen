import type { IncomingMessage, ServerResponse } from 'node:http';
import type * as routeEntry from './clob_l1_http.js';
import type * as configEntry from './builder_code.js';
import * as route from './retired_clob_l1_route.ts';
import * as config from './builder_code_config.ts';
const publicRoute: typeof routeEntry = route;
const nativeRoute: typeof route = publicRoute;
const publicConfig: typeof configEntry = config;
const nativeConfig: typeof config = publicConfig;
declare const req: IncomingMessage;
declare const res: ServerResponse;
const ignoredArgument: unknown = { synthetic: true };
const handled: Promise<true> = route.handlePolymarketClobL1ApiCreds(req, res, ignoredArgument);
const withoutReader: Promise<true> = route.handlePolymarketClobL1ApiCreds(req, res);
const code: string = config.resolvePolymarketBuilderCode();
const defaultLiteral: typeof configEntry.POLYMARKET_BUILDER_CODE_DEFAULT = config.POLYMARKET_BUILDER_CODE_DEFAULT;
// @ts-expect-error A native HTTP response is required.
route.handlePolymarketClobL1ApiCreds(req);
// @ts-expect-error The endpoint remains asynchronous.
const synchronous: true = route.handlePolymarketClobL1ApiCreds(req, res);
// @ts-expect-error Resolved Builder Code is a string.
const numeric: number = config.resolvePolymarketBuilderCode();
void [publicRoute, nativeRoute, publicConfig, nativeConfig, handled, withoutReader, code, defaultLiteral, synchronous, numeric];
