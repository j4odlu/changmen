import { describe, expect, it, vi } from "vitest";
import { allocate, backfillOfficialSales, GROUPS, OWNER, planBackfill, units, WALLET } from "./backfill-ni01-potn9ki-zenith-sells-20261108.mjs";

function fixture() {
  const rows = [], facts = [];
  for (const group of GROUPS) {
    for (const [id, orderId, shares, cost, storedShares] of group.buys) {
      const at = 1793957600000 + rows.length * 60000;
      rows.push({ id, user_id: OWNER, player_id: "308", order_id: orderId, provider: "Polymarket",
        link: String(at), match: "potn9ki vs Zenith", bet: group.bet, item: "potn9ki", odds: 2.2,
        bet_money: Number(cost) * 6.7, money: 0, status: "None", create_at: String(at),
        raw: { pmSide: "buy", pmOrigin: "changmen", pmShares: Number(storedShares || shares), pmStakeUsdc: Math.round(Number(cost) * 10000) / 10000,
          pmSellState: "open", pmTokenId: group.token, pmConditionId: group.condition, clientMarket: { matchId: 9657 } } });
      facts.push({ type: "TRADE", proxy_wallet: WALLET, side: "BUY", token_id: group.token, condition_id: group.condition,
        outcome: "potn9ki", size: Number(shares), usdc_size: Number(cost), timestamp: at / 1000 + 4, transaction_hash: `buy-${id}` });
    }
    facts.push({ type: "TRADE", proxy_wallet: WALLET, side: "SELL", token_id: group.token, condition_id: group.condition,
      outcome: "potn9ki", size: Number(group.shares), usdc_size: Number(group.proceeds), timestamp: 1794149193,
      price: 0.43, transaction_hash: group.tx });
  }
  const evidence = { wallet: WALLET, capturedAt: new Date().toISOString(), activity: {
    url: `https://data-api.polymarket.com/v2/activity?user=${WALLET}`,
    pagination: { has_more: false, next_cursor: null }, data: facts } };
  return { rows, evidence };
}

function fakeDatabase(rows, { insertFails = false } = {}) {
  let data = structuredClone(rows), before;
  const query = vi.fn(async (sql, params = []) => {
    if (sql.startsWith("BEGIN")) before = structuredClone(data);
    if (sql === "ROLLBACK") data = structuredClone(before);
    if (sql.includes("FROM profiles")) return { rows: [{ owner: OWNER, user_name: "Ni01", provider: "Polymarket", funder: WALLET }] };
    if (sql.startsWith("SELECT * FROM orders")) return { rows: structuredClone(data) };
    if (sql.startsWith("UPDATE orders")) {
      const row = data.find(r => r.id === params[0]);
      row.money = params[1]; row.raw = JSON.parse(params[2]); row.status = "None";
      return { rowCount: 1, rows: [{ id: row.id }] };
    }
    if (sql.startsWith("INSERT INTO orders")) {
      if (insertFails) return { rowCount: 0, rows: [] };
      const keys = ["user_id", "player_id", "order_id", "link", "provider", "match", "bet", "item", "odds", "bet_money", "money", "status", "create_at", "raw"];
      const row = Object.fromEntries(keys.map((k, i) => [k, k === "raw" ? JSON.parse(params[i]) : params[i]]));
      row.id = `new-${data.length}`; data.push(row);
      return { rowCount: 1, rows: [{ id: row.id }] };
    }
    return { rows: [], rowCount: 0 };
  });
  return { query, rows: () => structuredClone(data) };
}

describe("NI01 official PM sales backfill", () => {
  it("conserves both actual sale sizes and net cash, charging each original cost once", () => {
    const { rows, evidence } = fixture(); const plan = planBackfill(rows, evidence);
    expect(plan.patches).toHaveLength(7); expect(plan.inserts).toHaveLength(7);
    expect(plan.totals).toEqual({ costUsdc: 209.38067, proceedsUsdc: 204.85607, pnlUsdc: -4.5246, moneyCny: -30.088589 });
    for (const group of GROUPS) {
      const items = plan.allocations.filter(a => a.bet === group.bet);
      expect(items.reduce((s, a) => s + units(a.soldShares), 0n)).toBe(units(group.shares));
      expect(items.reduce((s, a) => s + units(a.proceedsUsdc), 0n)).toBe(units(group.proceeds));
      expect(items.every(a => a.dustShares >= 0 && a.dustShares < 0.01)).toBe(true);
    }
    for (const patch of plan.patches) {
      expect(patch.raw.pmStakeUsdc).toBe(0); expect(patch.raw.pmSellState).toBe("closed");
      expect(patch.raw.betMoney).toBe(rows.find(r => r.id === patch.id).bet_money);
      expect(patch.raw.pmMatchResult).toBeUndefined(); expect(patch.raw.pmSettlement).toBeUndefined();
      expect(patch.raw.positionEvents.sells).toHaveLength(1);
    }
    expect(plan.inserts.every(r => r.money === 0 && r.raw.pmBuyOrderId)).toBe(true);
  });
  it("uses exact integer allocation even for uneven remainders", () => {
    expect(allocate(10n, [1n, 1n, 1n])).toEqual([4n, 3n, 3n]);
  });
  it("matches repeated same-size/same-cost buys by their individual transaction times", () => {
    const { rows, evidence } = fixture();
    const repeated = evidence.activity.data.filter(r => r.side === "BUY" && r.size === 64.333334);
    expect(repeated).toHaveLength(3);
    expect(planBackfill(rows, evidence).patches).toHaveLength(7);
    repeated[1].timestamp = repeated[0].timestamp;
    expect(() => planBackfill(rows, evidence)).toThrow(/Official buy cost\/share mismatch/);
  });
  it.each(["foreign-owner", "changed-shares", "prior-sale", "manual-reject", "gtc"])("refuses unsafe existing state: %s", scenario => {
    const { rows, evidence } = fixture();
    if (scenario === "foreign-owner") rows[0].user_id = "other";
    if (scenario === "changed-shares") rows[0].raw.pmShares = 61;
    if (scenario === "prior-sale") rows[0].raw.pmAttributedSellShares = 1;
    if (scenario === "manual-reject") rows[0].status = "Reject";
    if (scenario === "gtc") rows[0].raw.pmGtcExecutionId = "some-execution";
    expect(() => planBackfill(rows, evidence)).toThrow();
  });
  it.each(["truncated", "wrong-wallet", "changed-net-cash", "wrong-transaction"])("refuses invalid official evidence: %s", scenario => {
    const { rows, evidence } = fixture();
    if (scenario === "truncated") evidence.activity.pagination.has_more = true;
    if (scenario === "wrong-wallet") evidence.wallet = "0x0000";
    const sale = evidence.activity.data.find(r => r.side === "SELL");
    if (scenario === "changed-net-cash") sale.usdc_size++;
    if (scenario === "wrong-transaction") sale.transaction_hash = "unrelated";
    expect(() => planBackfill(rows, evidence)).toThrow();
  });
  it("does not write anything during a dry run", async () => {
    const { rows, evidence } = fixture(); const db = fakeDatabase(rows);
    expect((await backfillOfficialSales(db, evidence)).changedBuys).toBe(7);
    expect(db.rows()).toEqual(rows);
    expect(db.query.mock.calls.some(([sql]) => /^(UPDATE|INSERT)/.test(sql))).toBe(false);
  });
  it("backs up before mutation, commits seven buys/seven sells, then reruns as a no-op", async () => {
    const { rows, evidence } = fixture(); const db = fakeDatabase(rows);
    const backup = vi.fn(async data => { expect(db.rows()).toEqual(rows); expect(data.rows).toEqual(rows); return "durable-backup.json"; });
    const first = await backfillOfficialSales(db, evidence, { apply: true, saveBackup: backup });
    expect(first.changedBuys).toBe(7); expect(first.createdSells).toBe(7); expect(backup).toHaveBeenCalledOnce();
    const after = db.rows(); expect(after).toHaveLength(14);
    const second = await backfillOfficialSales(db, evidence, { apply: true, saveBackup: backup });
    expect(second.changedBuys).toBe(0); expect(second.createdSells).toBe(0); expect(db.rows()).toEqual(after);
    expect(backup).toHaveBeenCalledOnce();
  });
  it("rolls back all seven buy patches on a sell insert conflict", async () => {
    const { rows, evidence } = fixture(); const db = fakeDatabase(rows, { insertFails: true });
    await expect(backfillOfficialSales(db, evidence, { apply: true, saveBackup: async () => "backup.json" })).rejects.toThrow(/Concurrent/);
    expect(db.rows()).toEqual(rows);
  });
  it("accepts normal four-decimal currency display round-trips without rewriting official cash", async () => {
    const { rows, evidence } = fixture(); const db = fakeDatabase(rows);
    await backfillOfficialSales(db, evidence, { apply: true, saveBackup: async () => "backup.json" });
    const synced = db.rows();
    for (const row of synced) {
      delete row.raw.pmOfficialSellBackfill;
      if (row.raw.pmSide === "sell") row.bet_money = Math.round(row.bet_money / 6.7 * 10000) / 10000 * 6.7;
      else row.raw.pmShares = Math.max(row.raw.pmShares, Math.round(row.raw.pmShares * 10000) / 10000);
    }
    const plan = planBackfill(synced, evidence);
    expect(plan.patches).toEqual([]); expect(plan.inserts).toEqual([]);
    expect(plan.totals.proceedsUsdc).toBe(204.85607); expect(plan.totals.pnlUsdc).toBe(-4.5246);
  });
  it("refuses mutation without a completed durable backup", async () => {
    const { rows, evidence } = fixture(); const db = fakeDatabase(rows);
    await expect(backfillOfficialSales(db, evidence, { apply: true, saveBackup: async () => null })).rejects.toThrow(/backup/);
    expect(db.rows()).toEqual(rows);
  });
});
