import { beforeEach, afterEach, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ pool: null, ready: vi.fn(), query: vi.fn() }));
vi.mock("./pg_pool.js", () => ({ ensurePgPoolReady: h.ready, getPgPool: () => h.pool }));
const load = () => import("./admin_maintenance.js");
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); h.ready.mockReset().mockResolvedValue(undefined); h.query.mockReset().mockResolvedValue({ rows: [] }); h.pool = { query: h.query }; });
afterEach(() => vi.restoreAllMocks());
it("retains readiness before read-only shared-account query and raw row identity", async () => {
  const m = await load(), rows = [{ key: "shared", player_id: 1 }]; h.query.mockResolvedValueOnce({ rows });
  expect(await m.readSharedVenueAccountRows()).toBe(rows); expect(h.ready).toHaveBeenCalledTimes(1);
  expect(h.ready.mock.invocationCallOrder[0]).toBeLessThan(h.query.mock.invocationCallOrder[0]);
  expect(h.query.mock.calls[0][0]).toContain("COUNT(DISTINCT owner_user_id) > 1");
});
it("keeps duplicate query order and complete query result identity", async () => {
  const m = await load(), sameUser = { rows: [{ oid: "one" }], rowCount: 1, extra: "keep" }, crossUser = { rows: [{ oid: "two" }], rowCount: 1 };
  h.query.mockResolvedValueOnce(sameUser).mockResolvedValueOnce(crossUser);
  const result = await m.readDuplicateOrderRows(); expect(result.sameUser).toBe(sameUser); expect(result.crossUser).toBe(crossUser);
  expect(h.query.mock.calls[0][0]).toContain("HAVING COUNT(*) > 1"); expect(h.query.mock.calls[1][0]).toContain("HAVING COUNT(DISTINCT o.user_id) > 1");
});
it("keeps missing-storage and initialization failure behavior", async () => {
  const m = await load(); h.pool = null;
  await expect(m.readSharedVenueAccountRows()).rejects.toThrow("数据库未就绪"); await expect(m.readDuplicateOrderRows()).rejects.toThrow("数据库未就绪"); expect(h.query).not.toHaveBeenCalled();
  const raw = Error("ready"); h.ready.mockRejectedValueOnce(raw); await expect(m.readSharedVenueAccountRows()).rejects.toBe(raw);
});
it("propagates duplicate read failures without starting the second query", async () => {
  const m = await load(), raw = Error("SQL"); h.query.mockRejectedValueOnce(raw);
  await expect(m.readDuplicateOrderRows()).rejects.toBe(raw); expect(h.query).toHaveBeenCalledTimes(1);
});
it("retains linked GTC audit reads and rollback after successful snapshot", async () => {
  const m = await load(), calls = [], rows = [{ raw: { pmGtcExecutionId: "execution" } }], gtc = [{ id: "execution" }], counterparts = [{ id: "counterpart" }];
  const client = { async query(sql, values) {
    calls.push([sql, values]); if (sql.includes("current_setting")) return { rows: [{ read_only: "on", captured_at: "at" }] };
    if (sql.includes("to_regclass")) return { rows: [{ relation: "pm_gtc_executions" }] };
    if (sql.includes("SELECT id::text AS id")) return { rows: gtc };
    if (sql.includes("JOIN pm_gtc_executions")) return { rows: counterparts };
    if (sql.includes("WHERE provider = 'Polymarket'")) return { rows };
    return { rows: [] };
  } };
  const result = await m.readPolymarketHistoryAuditSnapshot(client); expect(result.rows).toBe(rows); expect(result.gtcRows).toBe(gtc); expect(result.counterpartRows).toBe(counterparts);
  expect(calls.at(-1)[0]).toBe("ROLLBACK"); expect(calls.filter(([, values]) => values).map(([, values]) => values)).toEqual([[["execution"]], [["execution"]]]);
});
it("keeps rollback failure precedence and invalid-client guard", async () => {
  const m = await load(); await expect(m.readPolymarketHistoryAuditSnapshot(null)).rejects.toThrow("dedicated audit client");
  const raw = Error("rollback"); const client = { async query(sql) { if (sql === "ROLLBACK") throw raw; return { rows: [{ read_only: "off" }] }; } };
  await expect(m.readPolymarketHistoryAuditSnapshot(client)).rejects.toBe(raw);
});
