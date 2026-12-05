/** [changmen 扩展] One-off official-sale attribution. No venue calls or order submission. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Currency, getExchange } from "@changmen/shared/currency";

export const CASE_ID = "ni02-potn9ki-zenith-official-sells-20261108";
export const OWNER = "3391f9ae-23e8-455e-857b-465ac86a7857";
export const WALLET = "0xc3191c0f74e8292027e1edf5f1561e02723626e7";
export const GROUPS = [
  { bet: "地图1", condition: "0x45193ce2a232679620f8839e12197a440ea6855c6d6e016c6736b14485db30e2",
    token: "45713586572185817012403230735966227351270075852519231182016652758110908904229",
    tx: "0x4d61d3b2075484ad1794fb82a036af61dc51cb4ae2bcdbc3e6a0cb5872b112a1", shares: "184.25", proceeds: "77.64389",
    buys: [
      ["53625503", "0x1fe1a943fad53b1541bbcf3eb8ab2d6ed89506abf14004ebfbbbe8d9d2dec099", "60.3125", "29.8764"],
      ["53629072", "0x5d9ae1cff72d7258cbc8be767f62b637b683491a1ad4e867a59ef4b3befae311", "64.861334", "29.92512"],
      ["53636181", "0x0fa148304b33a85a1a9eccb0fdf1fe8dc7523fb72e3c48ed96ad7286e8500bee", "59.081633", "29.86191"],
    ] },
  { bet: "全场", condition: "0xe37fe303c9c5085b4dd9cfaa8fabe6cf2a6d8b55676ad2484faea28b97d2efd2",
    token: "23809250287895916897526111795935500243116029250699038548107949878080368325112",
    tx: "0x0dd03cee521b3fd19d871a8db40deb71c2e142579784520907121b71d06b6d37", shares: "128.51", proceeds: "50.40096",
    buys: [
      ["53645677", "0x71b220ce82007fc8bd31241666a9978c792eba137775620a5c0ad9f970d52123", "64.929334", "29.92579"],
      ["53646526", "0xb9de1794216ea7bf53218976b907208bd43dd9395dd6d95ed1116320e8cc359f", "63.586957", "29.91217"],
    ] },
];
const number = units => Number(units) / 1e6;
const cash = value => Math.round(value * 1e6) / 1e6;
const near = (a, b) => Math.abs(Number(a) - Number(b)) < 1e-8;
export function units(value) {
  const m = String(value).match(/^(\d+)(?:\.(\d{1,6}))?$/);
  assert(m, `Invalid six-decimal official amount: ${value}`);
  return BigInt(m[1]) * 1000000n + BigInt((m[2] || "").padEnd(6, "0"));
}

/** Largest remainders: exact conservation of six-decimal cash and shares. */
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0n);
  assert(sum > 0n && total >= 0n && weights.every(w => w > 0n));
  const out = weights.map(w => total * w / sum);
  const priority = weights.map((w, i) => ({ i, remainder: total * w % sum }))
    .sort((a, b) => a.remainder === b.remainder ? a.i - b.i : a.remainder > b.remainder ? -1 : 1);
  let left = total - out.reduce((a, b) => a + b, 0n);
  for (let i = 0; left > 0n; i++, left--) out[priority[i].i]++;
  return out;
}
export const saleId = (group, buyId) => `pm-official-sale:${group.tx}:${buyId}`;

export function planBackfill(rows, evidence, fx = getExchange(Currency.USDT)) {
  assert.equal(evidence.wallet.toLowerCase(), WALLET);
  assert.equal(evidence.activity.pagination.has_more, false);
  assert.equal(evidence.activity.pagination.next_cursor, null);
  assert.equal(new URL(evidence.activity.url).origin, "https://data-api.polymarket.com");
  assert.equal(new URL(evidence.activity.url).pathname, "/v2/activity");
  const facts = evidence.activity.data;
  assert.equal(facts.length, 7, "Expected exactly five buys and two official sales");
  assert.equal(fx, 6.65, "Review currency policy before reusing this maintenance operation");
  for (const fact of facts) {
    assert.equal(fact.type, "TRADE");
    assert.equal(fact.proxy_wallet.toLowerCase(), WALLET);
    assert.equal(fact.outcome, "potn9ki");
  }
  const expectedBuyIds = new Set(GROUPS.flatMap(g => g.buys.map(b => b[0])));
  const expectedSellIds = new Set(GROUPS.flatMap(g => g.buys.map(b => saleId(g, b[1]))));
  assert(rows.every(r => expectedBuyIds.has(String(r.id)) || expectedSellIds.has(r.order_id)), "Unexpected related sell: inspect before attribution");
  const patches = [], inserts = [], allocations = [];
  for (const group of GROUPS) {
    const sales = facts.filter(r => r.side === "SELL" && r.condition_id === group.condition && r.token_id === group.token);
    assert.equal(sales.length, 1);
    const sale = sales[0];
    assert.equal(sale.transaction_hash, group.tx);
    assert.equal(units(sale.size), units(group.shares));
    assert.equal(units(sale.usdc_size), units(group.proceeds));
    const weights = group.buys.map(b => units(b[2]));
    const shares = allocate(units(group.shares), weights);
    const proceeds = allocate(units(group.proceeds), weights);
    for (let i = 0; i < group.buys.length; i++) {
      const [id, orderId, fill, cost] = group.buys[i];
      const found = rows.filter(r => String(r.id) === id);
      assert.equal(found.length, 1, `Missing/duplicate buy ${id}`);
      const row = found[0], raw = row.raw || {};
      const sellId = saleId(group, orderId);
      const existingSale = rows.find(r => r.order_id === sellId);
      assert.equal(row.user_id, OWNER); assert.equal(Number(row.player_id), 327);
      assert.equal(row.provider, "Polymarket"); assert.equal(row.order_id, orderId);
      assert.equal(raw.pmSide, "buy"); assert.equal(raw.pmOrigin, "changmen");
      assert.equal(raw.pmTokenId, group.token); assert.equal(raw.pmConditionId, group.condition);
      // An already attributed buy can receive a four-decimal CLOB fill mirror;
      // initial attribution still requires the exact official six-decimal fill.
      if (existingSale) assert(Math.abs(Number(raw.pmShares) - Number(fill)) <= 0.000100001, `Closed fill differs: ${id}`);
      else assert.equal(units(raw.pmShares), units(fill));
      assert.equal(raw.clientMarket?.matchId, 9657);
      assert.equal(row.match, "potn9ki vs Zenith"); assert.equal(row.item, "potn9ki");
      assert(!raw.pmGtcExecutionId, "GTC requires its own execution ledger");
      const buys = facts.filter(r => r.side === "BUY" && r.condition_id === group.condition && r.token_id === group.token
        && units(r.size) === units(fill) && units(r.usdc_size) === units(cost));
      assert.equal(buys.length, 1, `Official buy cost/share mismatch ${id}`);
      assert(Math.abs(buys[0].timestamp * 1000 - Number(row.create_at)) < 15000, "Buy time mismatch");
      assert(sale.timestamp > buys[0].timestamp);
      const dust = weights[i] - shares[i];
      assert(dust >= 0n && dust < 10000n, "Remaining position exceeds the dust threshold");
      const pnl = number(proceeds[i] - units(cost));
      const money = cash(pnl * fx), at = sale.timestamp * 1000;
      const event = { id: sellId, at, shares: number(shares[i]), price: sale.price,
        proceeds: number(proceeds[i]), pnl, origin: "changmen", status: "closed" };
      const receipt = { caseId: CASE_ID, source: "polymarket_official_activity", wallet: WALLET, tx: group.tx,
        buyTx: buys[0].transaction_hash, buyCostUsdc: Number(cost), actualSoldShares: number(shares[i]),
        dustShares: number(dust), dustCostPolicy: "full_buy_cost_expensed_on_dust_close", fx,
        allocation: "pro_rata_fill_shares_largest_remainders_6dp" };
      const buyRaw = { ...raw, pmSide: "buy", pmOrigin: "changmen", pmSellState: "closed", pmStakeUsdc: 0,
        pmAttributedSellShares: Number(fill), pmRealizedPnlUsdc: pnl, pmSellProceeds: number(proceeds[i]),
        pmLastSellOrderId: sellId, money, reward: 0, status: "none", betMoney: row.bet_money,
        positionEvents: { ...(raw.positionEvents || {}), sells: [event] }, pmOfficialSellBackfill: receipt };
      const sellRaw = { provider: "Polymarket", orderId: sellId, match: row.match, bet: row.bet,
        item: `平仓 ${row.item}`, odds: 1 / sale.price, createAt: at, link: Number(row.link),
        betMoney: cash(number(proceeds[i]) * fx), money: 0, reward: 0, status: "none",
        game: raw.game || "DOTA2", clientMarket: raw.clientMarket, pmOrigin: "changmen", pmSide: "sell",
        pmBuyOrderId: orderId, pmTokenId: group.token, pmConditionId: group.condition,
        pmShares: number(shares[i]), pmStakeUsdc: Number(cost), pmFillPrice: sale.price,
        pmRealizedPnlUsdc: pnl, pmOfficialSellBackfill: receipt };
      const sellRow = { user_id: OWNER, player_id: 327, order_id: sellId, provider: "Polymarket", link: row.link,
        match: row.match, bet: row.bet, item: sellRaw.item, odds: sellRaw.odds, bet_money: sellRaw.betMoney,
        money: 0, status: "None", create_at: at, raw: sellRaw };
      if (existingSale) {
        assert.equal(raw.pmSellState, "closed"); assert.equal(raw.pmLastSellOrderId, sellId);
        for (const [a, b] of [[raw.pmAttributedSellShares, fill], [raw.pmStakeUsdc, 0],
          [raw.pmRealizedPnlUsdc, pnl], [raw.pmSellProceeds, number(proceeds[i])], [row.money, money],
          [existingSale.money, 0], [existingSale.raw?.pmShares, event.shares]]) assert(near(a, b), `Existing backfill differs: ${id}`);
        // Venue synchronization round-trips this CNY display mirror through a
        // four-decimal USDC value. The buy/event retain the exact official cash.
        assert(Math.abs(Number(existingSale.bet_money) - sellRow.bet_money) < 0.001, `Sale display cash differs: ${id}`);
        assert.equal(existingSale.user_id, OWNER); assert.equal(Number(existingSale.player_id), 327);
        assert.equal(existingSale.raw?.pmBuyOrderId, orderId); assert.equal(existingSale.raw?.pmSide, "sell");
        assert.equal(existingSale.link, row.link);
        assert(raw.positionEvents?.sells?.some(e => e.id === sellId && near(e.proceeds, event.proceeds)), "Missing durable position event");
      }
      else {
        assert.equal(String(row.status).toLowerCase(), "none", `Buy status changed ${id}`);
        assert.equal(raw.pmSellState, "open", `Existing sale progress ${id}`);
        assert(!Number(raw.pmAttributedSellShares) && !Number(raw.pmSellProceeds) && !Number(row.money));
        assert(!(raw.positionEvents?.sells?.length), "Existing position events must be reviewed");
        assert(Math.abs(Number(raw.pmStakeUsdc) - Number(cost)) <= 0.000051, "Stored cost changed");
        patches.push({ id, money, raw: buyRaw }); inserts.push(sellRow);
      }
      allocations.push({ buyId: id, sellId, bet: group.bet, boughtShares: Number(fill), soldShares: event.shares,
        dustShares: number(dust), costUsdc: Number(cost), proceedsUsdc: event.proceeds, pnlUsdc: pnl, moneyCny: money });
    }
  }
  return { caseId: CASE_ID, fx, patches, inserts, allocations,
    totals: { costUsdc: cash(allocations.reduce((s, r) => s + r.costUsdc, 0)),
      proceedsUsdc: cash(allocations.reduce((s, r) => s + r.proceedsUsdc, 0)),
      pnlUsdc: cash(allocations.reduce((s, r) => s + r.pnlUsdc, 0)),
      moneyCny: cash(allocations.reduce((s, r) => s + r.moneyCny, 0)) } };
}

export async function backfillOfficialSales(client, evidence, { apply = false, saveBackup } = {}) {
  if (apply) assert(Date.now() - Date.parse(evidence.capturedAt) < 3600000, "Refresh official evidence before apply");
  await client.query(apply ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '20s'");
    const { rows: owners } = await client.query(`SELECT p.id::text AS owner, p.user_name, pl.provider,
      ((pl.account_data->>'token')::jsonb)->>'funder' AS funder
      FROM profiles p JOIN players pl ON pl.owner_user_id=p.id
      WHERE pl.id=327 AND pl.deleted_at IS NULL${apply ? " FOR SHARE OF p,pl" : ""}`);
    assert.equal(owners.length, 1); assert.equal(owners[0].owner, OWNER);
    assert.equal(owners[0].user_name.toLowerCase(), "ni02"); assert.equal(owners[0].provider, "Polymarket");
    assert.equal(owners[0].funder.toLowerCase(), WALLET);
    const ids = GROUPS.flatMap(g => g.buys.map(b => b[0]));
    const buyOrderIds = GROUPS.flatMap(g => g.buys.map(b => b[1]));
    const params = [OWNER, 327, ids, buyOrderIds, GROUPS.map(g => g.token)];
    const select = `SELECT * FROM orders WHERE user_id=$1 AND player_id=$2 AND
      (id=ANY($3::bigint[]) OR raw->>'pmBuyOrderId'=ANY($4::text[]) OR
        (raw->>'pmSide'='sell' AND raw->>'pmTokenId'=ANY($5::text[]))) ORDER BY id`;
    const { rows } = await client.query(select + (apply ? " FOR UPDATE" : ""), params);
    const plan = planBackfill(rows, evidence);
    let backup;
    if (apply && plan.patches.length) {
      assert.equal(typeof saveBackup, "function", "Durable backup required before mutation");
      backup = await saveBackup({ caseId: CASE_ID, capturedAt: new Date().toISOString(), rows, evidence, plan });
      assert(backup, "Missing durable backup path");
      for (const patch of plan.patches) {
        const result = await client.query(`UPDATE orders SET money=$2,status='None',raw=$3::jsonb
          WHERE id=$1 AND user_id=$4 AND player_id=327 RETURNING id`, [patch.id, patch.money, JSON.stringify(patch.raw), OWNER]);
        assert.equal(result.rowCount, 1);
      }
      for (const row of plan.inserts) {
        const keys = ["user_id", "player_id", "order_id", "link", "provider", "match", "bet", "item", "odds", "bet_money", "money", "status", "create_at", "raw"];
        const result = await client.query(`INSERT INTO orders (${keys.join(",")}) VALUES
          ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
          ON CONFLICT (user_id,order_id,player_id) DO NOTHING RETURNING id`, keys.map(key => key === "raw" ? JSON.stringify(row.raw) : row[key]));
        assert.equal(result.rowCount, 1, "Concurrent/duplicate sale: rollback and inspect");
      }
      const after = (await client.query(select, params)).rows;
      assert.equal(planBackfill(after, evidence).patches.length, 0, "Post-write verification failed");
    }
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    return { applied: apply, changedBuys: plan.patches.length, createdSells: plan.inserts.length,
      totals: plan.totals, allocations: plan.allocations, backup };
  }
  catch (error) { await client.query("ROLLBACK").catch(() => {}); throw error; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  assert(args.every(a => a === "--apply"), "Only --apply is supported; default is read only");
  const directory = fileURLToPath(new URL("../../output/ni02-potn9ki-zenith-sells-20261108/", import.meta.url));
  const evidenceText = await readFile(path.join(directory, "official-evidence.json"), "utf8");
  const evidence = JSON.parse(evidenceText.replace(/^\uFEFF/, ""));
  const { ensurePgPoolReady } = await import("@changmen/db");
  const pool = await ensurePgPoolReady(), client = await pool.connect();
  try {
    const result = await backfillOfficialSales(client, evidence, { apply: args.includes("--apply"), saveBackup: async data => {
      await mkdir(directory, { recursive: true });
      const file = path.join(directory, `before-and-plan-${Date.now()}.json`);
      await writeFile(file, JSON.stringify({ ...data, evidenceSha256: createHash("sha256").update(evidenceText).digest("hex") }, null, 2), { flag: "wx", mode: 0o600 });
      return file;
    } });
    const report = path.join(directory, `${result.applied ? "applied" : "preview"}-${Date.now()}.json`);
    await writeFile(report, JSON.stringify(result, null, 2), { flag: "wx", mode: 0o600 });
    console.log(JSON.stringify({ ...result, report }, null, 2));
  }
  finally { client.release(); await pool.end(); }
}
