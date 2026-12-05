import { financialOrdersRelation, financialOrdersHookRow } from "./rds/native_orders.js";
import { localDayBounds } from "./rds/time_bounds.js";
import { querySessionWithReconnect } from "./rds/connection_retry.js";
import { parseJwtTtl, signJwt, verifyJwt, decodeJwtPayload } from "./rds/jwt.js";
const relation: string = financialOrdersRelation("o");
const raw: Record<string, unknown> = financialOrdersHookRow({ id: 1 });
const day: number = localDayBounds("2026-12-04").dayStart;
const query: Promise<{ rows: number[] }> = querySessionWithReconnect({ query: async () => ({ rows: [1] }) }, "SELECT 1", [], "read");
const fallback = { raw: true }; const ttl: number | typeof fallback = parseJwtTtl("bad", fallback);
const token: string = signJwt({ sub: "synthetic" }, "synthetic", 60);
const exp: unknown = verifyJwt(token, "synthetic")?.exp;
const decoded: unknown = decodeJwtPayload(token);
void [relation, raw, day, query, ttl, exp, decoded];
// @ts-expect-error numeric dates are returned as milliseconds
const wrongDay: string = localDayBounds("2026-12-04").dayEnd;
// @ts-expect-error decoding arbitrary JSON does not promise claims
const wrongClaims: { sub: string } = decodeJwtPayload(token);
// @ts-expect-error query results must be asynchronous
querySessionWithReconnect({ query: () => ({ rows: [] }) }, "SELECT 1", [], "read");
// @ts-expect-error TTL arithmetic expects seconds as a number
signJwt({}, "synthetic", "60");
void [wrongDay, wrongClaims];
