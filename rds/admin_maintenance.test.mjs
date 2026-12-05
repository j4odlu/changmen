import { expect, test } from "vitest";
import { readPolymarketHistoryAuditSnapshot, readPolymarketSellCashAuditSnapshot } from "./admin_maintenance.js";

function fixture({ readOnly = "on", fail = false } = {}) {
  const calls = [], rows = [{ id: "1", provider: "Polymarket", raw: { pmTokenId: "101" } }];
  return { calls, rows, client: { async query(sql) {
    calls.push(sql);
    if (sql.includes("current_setting")) return { rows: [{ read_only: readOnly, captured_at: "audit-time" }] };
    if (sql.includes("FROM orders")) {
      if (fail) throw new Error("snapshot unavailable");
      return { rows };
    }
    return { rows: [] };
  } } };
}
test("historical PM audit reads all PM rows in a read-only snapshot and rolls back", async () => {
  const f = fixture();
  expect(await readPolymarketHistoryAuditSnapshot(f.client)).toEqual({ readOnly: true, capturedAt: "audit-time", rows: f.rows, gtcRows: [], counterpartRows: [] });
  expect(f.calls[0]).toBe("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  expect(f.calls.at(-1)).toBe("ROLLBACK");
  const select = f.calls.find(sql => sql.includes("FROM orders"));
  expect(select).toContain("WHERE provider = 'Polymarket'");
  expect(select).not.toMatch(/LIMIT|create_at\s*[<>]/i);
  expect(f.calls.join("\n")).not.toMatch(/\b(?:UPDATE|INSERT|DELETE|ALTER|TRUNCATE|COMMIT)\b/i);
});
test("audit fails closed if the connection is not read-only", async () => {
  const f = fixture({ readOnly: "off" });
  await expect(readPolymarketHistoryAuditSnapshot(f.client)).rejects.toThrow("read-only transaction");
  expect(f.calls.some(sql => sql.includes("FROM orders"))).toBe(false);
  expect(f.calls.at(-1)).toBe("ROLLBACK");
});
test("audit propagates query failures and releases its transaction", async () => {
  const f = fixture({ fail: true });
  await expect(readPolymarketHistoryAuditSnapshot(f.client)).rejects.toThrow("snapshot unavailable");
  expect(f.calls.at(-1)).toBe("ROLLBACK");
});

test("monthly cash audit bounds its snapshot and cannot write financial records", async () => {
  const calls = [];
  const client = { async query(sql, args) {
    calls.push({ sql, args });
    if (sql.includes('current_setting')) return { rows: [{ read_only: 'on', captured_at: 'snapshot-time' }] };
    if (sql.includes('LEFT JOIN profiles')) return { rows: [{ id: 'sale', player_id: '7' }] };
    if (sql.includes('FROM players')) return { rows: [{ id: '7' }] };
    if (sql.includes('JOIN orders b')) return { rows: [{ id: 'parent' }] };
    return { rows: [] };
  } };
  const result = await readPolymarketSellCashAuditSnapshot(client, { since: 1000, until: 2000 });
  expect(result).toMatchObject({ readOnly: true, capturedAt: 'snapshot-time', sales: [{ id: 'sale' }], parents: [{ id: 'parent' }], accounts: [{ id: '7' }] });
  expect(calls[0].sql).toBe('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  expect(calls.at(-1).sql).toBe('ROLLBACK');
  expect(calls.filter(call => call.sql.includes('create_at >=')).every(call => JSON.stringify(call.args) === '[1000,2000]')).toBe(true);
  expect(calls.find(call => call.sql.includes('FROM players')).args).toEqual([['7']]);
  expect(calls.map(call => call.sql).join('\n')).not.toMatch(/\b(?:UPDATE|INSERT|DELETE|ALTER|TRUNCATE|COMMIT)\b/i);
});

test("monthly cash audit rejects unbounded ranges before accessing the database", async () => {
  let queries = 0;
  const client = { async query() { queries++; } };
  for (const range of [{ since: 0, until: 33 * 86400000 }, { since: 2, until: 1 }, { since: NaN, until: 10 }]) {
    await expect(readPolymarketSellCashAuditSnapshot(client, range)).rejects.toThrow('bounded monthly range');
  }
  expect(queries).toBe(0);
});

test("monthly cash audit rolls back and stops if read-only mode is absent", async () => {
  const f = fixture({ readOnly: 'off' });
  await expect(readPolymarketSellCashAuditSnapshot(f.client, { since: 1000, until: 2000 })).rejects.toThrow('must be read only');
  expect(f.calls.at(-1)).toBe('ROLLBACK');
  expect(f.calls.some(sql => sql.includes('FROM orders'))).toBe(false);
});
