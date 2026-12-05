import type * as footballEntry from "./football_order_routes.js";
import type * as commonEntry from "./hg_follow.js";
import type * as v4Entry from "./v4_router.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import * as football from "./football_order_dispatch.ts";
import * as common from "./common_api_handler.ts";
import * as v4 from "./disabled_v4_handler.ts";
const footballBoundary: typeof footballEntry = football;
const footballReverse: typeof football = footballBoundary;
const commonBoundary: typeof commonEntry = common;
const commonReverse: typeof common = commonBoundary;
const v4Boundary: typeof v4Entry = v4;
const v4Reverse: typeof v4 = v4Boundary;
declare const req: IncomingMessage, res: ServerResponse;
const result: Promise<footballEntry.FootballRouteEnvelope | null> = football.handleFootballOrderAction("Client_ReservePodBet", { playerId: "7" }, { user: { id: "u" } });
const unauthenticated: Promise<footballEntry.FootballRouteEnvelope | null> = football.handleFootballOrderAction("Client_SaveFootballOrder", null, null);
const commonResult: Promise<boolean> = common.handleCommonApi(req, res, req.url);
const v4Result: Promise<boolean> = v4.handleV4Request(req, res);
declare const reply: footballEntry.FootballRouteEnvelope;
// @ts-expect-error Raw service messages must be narrowed before use as strings.
const message: string = reply.msg;
// @ts-expect-error Service info has no promised row shape at this dispatch boundary.
const row: string = reply.info.id;
// @ts-expect-error Request handlers remain asynchronous.
const handled: boolean = v4.handleV4Request(req, res);
// @ts-expect-error The HTTP response must expose the Node response contract.
common.handleCommonApi(req, {}, "/common/");
void [footballBoundary, footballReverse, commonBoundary, commonReverse, v4Boundary, v4Reverse, result, unauthenticated, commonResult, v4Result, message, row, handled];
