import assert from "node:assert/strict";
import crypto from "node:crypto";
import { afterEach, describe, it, vi } from "vitest";
import * as jwt from "./rds/jwt.js";
import { financialOrdersHookRow, financialOrdersRelation } from "./rds/native_orders.js";
import { localDayBounds, localMonthBounds } from "./rds/time_bounds.js";
import { isDisconnectedConnection, querySessionWithReconnect } from "./rds/connection_retry.js";
afterEach(() => vi.restoreAllMocks());
const secret = "synthetic-local-test-only";
describe("batched storage foundation behavior", () => {
  it("retains hook identity for ordinary rows and filters only own control fields", () => {
    const nested = {}, row = { id: 1, raw: nested };
    assert.equal(financialOrdersHookRow(row), row);
    const inherited = Object.assign(Object.create({ execution_id: "inherited" }), row);
    assert.equal(financialOrdersHookRow(inherited), inherited);
    const result = financialOrdersHookRow({ ...row, execution_id: undefined, financial_ready: false });
    assert.deepEqual(result, row); assert.equal(result.raw, nested);
  });
  it("retains existing alias validation without new normalization", () => {
    assert.equal(financialOrdersRelation("Orders_"), "orders Orders_");
    assert.equal(financialOrdersRelation(null), "orders");
    assert.throws(() => financialOrdersRelation("o1"), /非法/);
    assert.throws(() => financialOrdersRelation(" o"), /非法/);
  });
  it("retains calendar rollover rather than adding date validation", () => {
    const day = localDayBounds("2026-13-02"), month = localMonthBounds("2026-13");
    assert.equal(day.dayStart, new Date(2027, 0, 2).getTime());
    assert.equal(month.monthStart, new Date(2027, 0, 1).getTime());
    assert.equal(localDayBounds("2026-02-30").dayStart, new Date(2026, 2, 2).getTime());
  });
  it("retains current-clock fallback and the existing fixed invalid-day duration", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 4, 15));
    try { assert.deepEqual(localDayBounds("bad"), { dayStart: new Date(2026, 11, 4).getTime(), dayEnd: new Date(2026, 11, 4).getTime() + 86400000 }); assert.equal(localMonthBounds("").monthStart, new Date(2026, 11, 1).getTime()); }
    finally { vi.useRealTimers(); }
  });
  it.each(["ECONNRESET", "EPIPE", "ETIMEDOUT", "57P01", "57P02", "57P03", "08003", "08006"])("recognizes existing disconnect code %s", code => {
    assert.equal(isDisconnectedConnection({ code }), true); assert.equal(isDisconnectedConnection({ code: code.toLowerCase(), message: "other" }), code === code.toLowerCase());
  });
  it("preserves retry arguments, result identity and single warning", async () => {
    const values = ["synthetic"], result = { rows: [] }, error = Object.assign(Error("db disconnected"), { code: "08006" });
    const query = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(result), warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    assert.equal(await querySessionWithReconnect({ query }, "SELECT 1", values, "session"), result);
    assert.equal(query.mock.calls.length, 2); for (const call of query.mock.calls) { assert.equal(call[0], "SELECT 1"); assert.equal(call[1], values); } assert.equal(warn.mock.calls.length, 1);
  });
  it("propagates non-retry errors by identity", async () => {
    const marker = Object.assign(Error("constraint"), { code: "23505" }), query = vi.fn().mockRejectedValue(marker);
    await assert.rejects(querySessionWithReconnect({ query }, "SELECT 1", [], "read"), error => error === marker); assert.equal(query.mock.calls.length, 1);
  });
  it("keeps TTL syntax, units and raw fallback identity", () => {
    const fallback = {};
    for (const value of [null, "", "bad", "-1", "1.5h"]) assert.equal(jwt.parseJwtTtl(value, fallback), fallback);
    assert.equal(jwt.parseJwtTtl(" 2H ", 1), 7200); assert.equal(jwt.parseJwtTtl("0s", 1), 0);
  });
  it("keeps generated claims, overwrite order and expiry boundary", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000); vi.spyOn(crypto, "randomUUID").mockReturnValue("synthetic-id");
    const token = jwt.signJwt({ sub: "synthetic", iat: 1, exp: 1 }, secret, 1), payload = jwt.verifyJwt(token, secret);
    assert.equal(payload.iat, 1_800_000_000); assert.equal(payload.exp, 1_800_000_001); assert.equal(payload.jti, "synthetic-id");
    assert.equal(jwt.verifyJwt(token, "wrong"), null);
    Date.now.mockReturnValue(1_800_000_001_000); assert.equal(jwt.verifyJwt(token, secret), null); assert.equal(jwt.verifyJwt(token, secret, { allowExpired: true }).sub, "synthetic");
  });
  it("preserves legacy claims acceptance and modern claims checks", () => {
    const mint = payload => { const h = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"), p = Buffer.from(JSON.stringify(payload)).toString("base64url"); return `${h}.${p}.${crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url")}`; };
    const legacy = { exp: 9_000_000_000, sub: "legacy" };
    assert.deepEqual(jwt.verifyJwt(mint(legacy), secret), legacy);
    assert.equal(jwt.verifyJwt(mint({ ...legacy, iss: "other" }), secret), null);
    assert.equal(jwt.verifyJwt(mint({ ...legacy, exp: "9000000000" }), secret), null);
  });
  it.each([null, false, 0, "text", [1, 2], { sub: "x" }])("keeps decoder JSON result without adding validation %j", value => {
    const encoded = Buffer.from(JSON.stringify(value)).toString("base64url"); assert.deepEqual(jwt.decodeJwtPayload(`ignored.${encoded}.ignored`), value);
  });
});
