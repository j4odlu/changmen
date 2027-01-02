/** November 2026 read-only cash audit. Only SELECT and official HTTP GET; never saves orders. */
import assert from 'node:assert/strict';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import proxyAgent from 'https-proxy-agent';
import { ensurePgPoolReady } from '@changmen/db';
import { readPolymarketSellCashAuditSnapshot } from '@changmen/db/admin_maintenance.js';
import { Currency, getExchange } from '@changmen/shared/currency';
import { parsePolymarketTokenConfig, resolvePolymarketApiCreds, buildPolymarketL2HeadersFromToken } from '../../../core/integrations/polymarket/clob_l2.js';

const arg = process.argv.find(value => value.startsWith('--snapshot='));
const old = arg ? JSON.parse(await readFile(arg.slice(11), 'utf8')) : null;
const since = old ? Date.parse(old.since) : Date.parse('2026-11-01T00:00:00+08:00');
const until = old ? Date.parse(old.until) : Date.now();
const directory = old ? path.dirname(path.resolve(arg.slice(11))) : fileURLToPath(new URL(`../../../../../output/pm-sell-netcash-audit-20261115/${until}/`, import.meta.url));
await mkdir(directory, { recursive: true });
const pool = await ensurePgPoolReady(), client = await pool.connect();
let db;
try { db = await readPolymarketSellCashAuditSnapshot(client, { since, until }); }
finally { client.release(); await pool.end(); }
const credentials = new Map();
for (const row of db.accounts) {
  let config = parsePolymarketTokenConfig(row.account_data?.token);
  if (typeof config.token === 'string') config = parsePolymarketTokenConfig(config.token);
  const creds = resolvePolymarketApiCreds(config);
  credentials.set(String(row.id), { token: JSON.stringify(config), wallet: String(config.funder || config.funderAddress || creds.address || '').toLowerCase(),
    owner: row.owner_user_id, hasL2: !!(creds.address && creds.apiKey && creds.secret && creds.passphrase) });
}
const snapshot = old || { readOnly: true, capturedAt: db.capturedAt, since: new Date(since).toISOString(), until: new Date(until).toISOString(),
  timezone: 'Asia/Taipei', fx: getExchange(Currency.USDT), sales: db.sales, parents: db.parents,
  accounts: db.accounts.map(row => ({ id: row.id, name: row.player_name, wallet: credentials.get(String(row.id)).wallet })) };
if (!old) await writeFile(path.join(directory, 'snapshot.json'), JSON.stringify(snapshot, null, 2), { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ phase: 'snapshot', directory, count: snapshot.sales.length, parents: snapshot.parents.length, readOnly: true }));
const HttpsProxyAgent = proxyAgent.HttpsProxyAgent || proxyAgent;
const agent = new HttpsProxyAgent('http://127.0.0.1:7897');
const key = value => String(value ?? '').trim().toLowerCase();
const money = value => Math.round(value * 1e6) / 1e6;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let clockOffset = 0;
async function get(url, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const request = https.get(url, { agent, headers: { Accept: 'application/json', ...headers } }, response => {
          const chunks = []; response.on('data', part => chunks.push(part)); response.on('error', reject);
          response.on('end', () => {
            if (response.statusCode !== 200) return reject(Object.assign(new Error(`Official GET HTTP ${response.statusCode}`), { status: response.statusCode }));
            try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Error('Official GET returned invalid JSON')); }
          });
        });
        request.setTimeout(20000, () => request.destroy(new Error('Official GET timeout'))); request.on('error', reject);
      });
    } catch (error) {
      if (attempt >= 5 || ![undefined, 429, 500, 502, 503, 504].includes(error.status)) throw error;
      await delay(Math.min(15000, 500 * 2 ** attempt));
    }
  }
}
async function cached(name, read) {
  const file = path.join(directory, name + '.json');
  try { return JSON.parse(await readFile(file, 'utf8')).data; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const data = await read();
  await writeFile(file, JSON.stringify({ capturedAt: new Date().toISOString(), data }, null, 2), { flag: 'wx', mode: 0o600 });
  return data;
}
async function parallel(items, concurrency, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) { const index = next++; await fn(items[index], index); }
  }));
}
const activity = new Map();
await parallel(snapshot.accounts, 3, async account => {
  const wallet = credentials.get(String(account.id)).wallet;
  assert.equal(wallet, account.wallet);
  const rows = await cached(`activity-${wallet}`, async () => {
    const rows = [], seen = new Set(); let cursor;
    for (let page = 0; page < 30; page++) {
      const query = new URLSearchParams({ user: wallet, type: 'TRADE', side: 'SELL', limit: '1000',
        start: String(Math.floor(since / 1000) - 120), end: String(Math.ceil(until / 1000) + 120), sort_by: 'TIMESTAMP', sort_direction: 'DESC' });
      if (cursor) query.set('cursor', cursor);
      const body = await get('https://data-api.polymarket.com/v2/activity?' + query);
      assert(Array.isArray(body.data) && typeof body.pagination?.has_more === 'boolean');
      rows.push(...body.data);
      if (!body.pagination.has_more) { assert.equal(body.pagination.next_cursor, null); return rows; }
      const next = body.pagination.next_cursor;
      assert(next && !seen.has(next) && body.data.length); seen.add(next); cursor = next;
    }
    throw new Error('Activity pagination incomplete');
  });
  activity.set(wallet, rows);
  console.log(JSON.stringify({ phase: 'activity', account: account.id, count: rows.length }));
});
const time = await get('https://clob.polymarket.com/time');
clockOffset = Number(time) - Math.floor(Date.now() / 1000);
assert(Number.isFinite(clockOffset));
async function clob(accountId, endpoint, query = '') {
  const credential = credentials.get(String(accountId)); assert(credential?.hasL2, 'Missing L2 credentials');
  const headers = buildPolymarketL2HeadersFromToken(credential.token, 'GET', endpoint, '', Math.floor(Date.now() / 1000) + clockOffset);
  assert(headers);
  return get('https://clob.polymarket.com' + endpoint + query, headers);
}
const parentByOrder = new Map(snapshot.parents.map(row => [`${row.user_id}:${row.player_id}:${key(row.order_id)}`, row]));
const accountTrades = new Map();
await parallel(snapshot.accounts, 3, async account => {
  const trades = await cached(`account-trades-${account.id}`, async () => {
    const rows = [], seen = new Set(); let cursor = 'MA==';
    for (let page = 0; page < 100; page++) {
      const query = new URLSearchParams({ after: String(Math.floor(since / 1000) - 120), before: String(Math.ceil(until / 1000) + 120), next_cursor: cursor });
      const body = await clob(account.id, '/data/trades', '?' + query);
      assert(Array.isArray(body?.data), 'Account trades response missing data');
      rows.push(...body.data);
      console.log(JSON.stringify({ phase: 'trades-page', account: account.id, page, count: body.data.length }));
      if (body.next_cursor === 'LTE=') return rows;
      assert(body.next_cursor && body.data.length && !seen.has(body.next_cursor), 'Account trades pagination incomplete');
      seen.add(body.next_cursor); cursor = body.next_cursor;
    }
    throw new Error('Account trades pagination exceeds bound');
  });
  accountTrades.set(String(account.id), trades);
  console.log(JSON.stringify({ phase: 'account-trades', account: account.id, count: trades.length, sampleKeys: Object.keys(trades[0] || {}) }));
});
function matchCash(wallet, condition, token, tx, shares) {
  const rows = (activity.get(wallet) || []).filter(row => row.type === 'TRADE' && row.side === 'SELL'
    && key(row.proxy_wallet) === wallet && key(row.condition_id) === key(condition) && row.token_id === token && key(row.transaction_hash) === tx);
  assert(rows.length, 'Official sale activity not found');
  const seen = new Set(); let amount = 0, quantity = 0, gross = 0;
  for (const row of rows) {
    assert(typeof row.usdc_size === 'number' && Number.isFinite(row.usdc_size) && row.usdc_size >= 0);
    assert(typeof row.size === 'number' && row.size > 0 && Number.isFinite(row.size));
    assert(typeof row.price === 'number' && row.price > 0 && row.price < 1);
    const id = JSON.stringify([row.transaction_hash, row.token_id, row.size, row.price, row.usdc_size]);
    if (seen.has(id)) continue; seen.add(id);
    amount += row.usdc_size; quantity += row.size; gross += row.size * row.price;
  }
  assert(Math.abs(quantity - shares) <= .0001, 'Shared transaction or mismatched sale quantity');
  return { net: money(amount), shares: quantity, gross: money(gross) };
}
const results = [], failures = [];
const ordinary = snapshot.sales.filter(row => /^0x[0-9a-f]{64}$/i.test(row.order_id));
await parallel(ordinary, 4, async sale => {
  try {
    const credential = credentials.get(String(sale.player_id)); assert.equal(credential.owner, sale.user_id);
    const order = await cached(`order-${sale.player_id}-${sale.order_id}`, () => clob(sale.player_id, '/data/order/' + sale.order_id));
    if (order) {
    assert.equal(key(order.id), key(sale.order_id)); assert.equal(order.side, 'SELL');
    assert.equal(order.asset_id, sale.raw.pmTokenId); assert.equal(key(order.market), key(sale.raw.pmConditionId));
    assert(order.associate_trades == null || Array.isArray(order.associate_trades));
    }
    const matchedTrades = (accountTrades.get(String(sale.player_id)) || []).filter(trade => key(trade.taker_order_id) === key(sale.order_id)
      || (trade.maker_orders || []).some(part => key(part.order_id) === key(sale.order_id)));
    const ids = order?.associate_trades?.length ? order.associate_trades : matchedTrades.map(trade => trade.id);
    assert(ids.length, 'No matching trade in complete account history');
    const fills = new Map();
    for (const id of [...new Set(ids)]) {
      const body = order?.associate_trades?.length ? await cached(`trade-${sale.player_id}-${id}`, () => clob(sale.player_id, '/data/trades', '?id=' + encodeURIComponent(id)))
        : { data: matchedTrades.filter(trade => trade.id === id) };
      const rows = Array.isArray(body) ? body : body.data;
      assert(Array.isArray(rows) && rows.length);
      for (const trade of rows) {
        assert.equal(key(trade.id), key(id));
        if (/^(TRADE_STATUS_)?FAILED$/i.test(trade.status)) continue;
        assert(/^(TRADE_STATUS_)?CONFIRMED$/i.test(trade.status), 'Sale is not confirmed');
        assert(/^0x[0-9a-f]{64}$/i.test(trade.transaction_hash));
        const legs = key(trade.taker_order_id) === key(sale.order_id)
          ? [{ asset_id: trade.asset_id, side: trade.side, matched_amount: trade.size }]
          : (trade.maker_orders || []).filter(part => key(part.order_id) === key(sale.order_id));
        assert(legs.length);
        let shares = 0;
        for (const leg of legs) {
          assert.equal(leg.asset_id, sale.raw.pmTokenId); assert.equal(leg.side, 'SELL'); shares += Number(leg.matched_amount);
        }
        assert(Number.isFinite(shares) && shares > 0);
        const fillKey = `${key(id)}:${trade.bucket_index ?? 0}`, fill = { tx: key(trade.transaction_hash), shares };
        assert(!fills.has(fillKey) || JSON.stringify(fills.get(fillKey)) === JSON.stringify(fill)); fills.set(fillKey, fill);
      }
    }
    const quantity = [...fills.values()].reduce((sum, fill) => sum + fill.shares, 0);
    if (order) assert(Math.abs(quantity - Number(order.size_matched)) <= .0001);
    assert(Math.abs(quantity - Number(sale.raw.pmShares)) <= .0001, 'Stored sale quantity differs');
    let net = 0, gross = 0;
    for (const tx of new Set([...fills.values()].map(fill => fill.tx))) {
      const shares = [...fills.values()].filter(fill => fill.tx === tx).reduce((sum, fill) => sum + fill.shares, 0);
      const cash = matchCash(credential.wallet, sale.raw.pmConditionId, sale.raw.pmTokenId, tx, shares);
      net += cash.net; gross += cash.gross;
    }
    const parent = parentByOrder.get(`${sale.user_id}:${sale.player_id}:${key(sale.raw.pmBuyOrderId)}`);
    assert(parent && parent.raw.pmSellState === 'closed');
    const events = parent.raw.positionEvents?.sells || [];
    assert.equal(events.length, 1, 'Multiple parent sale events require individual reconciliation');
    assert.equal(key(events[0].id), key(sale.order_id));
    const current = Number(parent.raw.pmSellProceeds); assert(Number.isFinite(current));
    assert(Math.abs(current - Number(events[0].proceeds)) < .0001, 'Parent cash/event disagreement');
    results.push({ id: sale.id, user: sale.user_name, playerId: sale.player_id, orderId: sale.order_id, parentId: parent.id,
      shares: quantity, gross: money(gross), net: money(net), fee: money(gross - net),
      storedParentProceeds: current, storedSellProceeds: money(Number(sale.bet_money) / snapshot.fx),
      reductionUsdc: money(current - net), reductionCny: money((current - net) * snapshot.fx),
      parentMoneyCny: Number(parent.money), parentRealizedPnlUsdc: parent.raw.pmRealizedPnlUsdc,
      eventPnlUsdc: Number(events[0].pnl), type: 'clob-order',
      transactions: [...new Set([...fills.values()].map(fill => fill.tx))] });
  } catch (error) { failures.push({ id: sale.id, user: sale.user_name, playerId: sale.player_id, orderId: sale.order_id, error: error.message }); }
  if ((results.length + failures.length) % 10 === 0) console.log(JSON.stringify({ phase: 'orders', completed: results.length + failures.length, total: ordinary.length, failed: failures.length }));
});
await writeFile(path.join(directory, 'ordinary-results.json'), JSON.stringify({ results, failures }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ phase: 'ordinary-complete', matched: results.length, failed: failures.length,
  reductionUsdc: money(results.reduce((sum, row) => sum + row.reductionUsdc, 0)), failures: failures.slice(0, 5), directory }, null, 2));
assert.equal(failures.length, 0, 'Incomplete official reconciliation');
const syntheticGroups = new Map();
for (const sale of snapshot.sales.filter(row => !/^0x[0-9a-f]{64}$/i.test(row.order_id))) {
  const match = /^pm-official-sale:(0x[0-9a-f]{64}):(0x[0-9a-f]{64})$/i.exec(sale.order_id);
  assert(match, 'Unknown sale identifier'); assert.equal(key(match[2]), key(sale.raw.pmBuyOrderId));
  const groupKey = `${sale.player_id}:${key(match[1])}:${sale.raw.pmTokenId}`;
  if (!syntheticGroups.has(groupKey)) syntheticGroups.set(groupKey, []);
  syntheticGroups.get(groupKey).push(sale);
}
const syntheticReceipts = [];
for (const sales of syntheticGroups.values()) {
  const first = sales[0], tx = key(first.order_id.split(':')[1]), credential = credentials.get(String(first.player_id));
  assert.equal(credential.owner, first.user_id);
  const quantity = sales.reduce((sum, sale) => sum + Number(sale.raw.pmShares), 0);
  const receipt = matchCash(credential.wallet, first.raw.pmConditionId, first.raw.pmTokenId, tx, quantity);
  const rows = sales.map(sale => {
    assert.equal(sale.raw.pmConditionId, first.raw.pmConditionId);
    const parent = parentByOrder.get(`${sale.user_id}:${sale.player_id}:${key(sale.raw.pmBuyOrderId)}`);
    assert(parent && parent.raw.pmSellState === 'closed');
    const events = parent.raw.positionEvents?.sells;
    assert.equal(events?.length, 1); assert.equal(events[0].id, sale.order_id);
    assert.equal(parent.raw.pmSellProceeds, events[0].proceeds);
    return { id: sale.id, user: sale.user_name, playerId: sale.player_id, orderId: sale.order_id, parentId: parent.id,
      shares: Number(sale.raw.pmShares), net: Number(parent.raw.pmSellProceeds), storedParentProceeds: Number(parent.raw.pmSellProceeds),
      storedSellProceeds: money(Number(sale.bet_money) / snapshot.fx), reductionUsdc: 0, reductionCny: 0,
      parentMoneyCny: Number(parent.money), parentRealizedPnlUsdc: parent.raw.pmRealizedPnlUsdc,
      eventPnlUsdc: Number(events[0].pnl), type: 'already-net-split', transactions: [tx] };
  });
  const storedNet = money(rows.reduce((sum, row) => sum + row.net, 0));
  assert.equal(storedNet, receipt.net, 'Previously allocated cash disagrees with official net receipt');
  syntheticReceipts.push({ playerId: first.player_id, tx, records: rows.length, ...receipt, storedNet });
  results.push(...rows);
}
assert.equal(results.length, snapshot.sales.length);
assert.equal(new Set(results.map(row => row.id)).size, results.length);
assert.equal(new Set(results.map(row => row.parentId)).size, results.length);
const sum = (rows, field) => money(rows.reduce((value, row) => value + Number(row[field] || 0), 0));
const byUser = [...new Set(results.map(row => row.user))].sort().map(user => {
  const rows = results.filter(row => row.user === user);
  return { user, records: rows.length, alreadyNetRecords: rows.filter(row => row.type === 'already-net-split').length,
    reductionUsdc: sum(rows, 'reductionUsdc'), reductionCny: money(sum(rows, 'reductionUsdc') * snapshot.fx) };
});
const summary = { since: snapshot.since, until: snapshot.until, timezone: snapshot.timezone, readOnly: true, officialReconciliationComplete: true,
  records: results.length, actualSellOrders: ordinary.length + syntheticReceipts.length, ordinaryOrders: ordinary.length,
  alreadyNetSplitRecords: results.length - ordinary.length, alreadyNetOfficialSales: syntheticReceipts.length,
  fxCnyPerUsdc: snapshot.fx, reductionUsdc: sum(results, 'reductionUsdc'), reductionCny: money(sum(results, 'reductionUsdc') * snapshot.fx),
  storedParentProceedsUsdc: sum(results, 'storedParentProceeds'), officialNetUsdc: sum(results, 'net'),
  ordinaryOfficialGrossUsdc: sum(results, 'gross'), ordinaryOfficialFeeUsdc: sum(results, 'fee'), byUser,
  cnyNote: 'Cash difference translated at current shared FX; existing CNY money includes historical FX and integer rounding, and is not recalculated in this read-only audit.' };
results.sort((a, b) => Number(a.id) - Number(b.id));
const fields = ['id', 'user', 'playerId', 'type', 'orderId', 'parentId', 'shares', 'storedParentProceeds', 'net', 'reductionUsdc', 'reductionCny', 'parentMoneyCny'];
const csv = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
await writeFile(path.join(directory, 'monthly-sells.csv'), '\ufeff' + fields.join(',') + '\r\n' + results.map(row => fields.map(field => csv(row[field])).join(',')).join('\r\n') + '\r\n', { mode: 0o600 });
const evidenceFiles = (await import('node:fs/promises')).readdir;
const hashes = {};
for (const name of (await evidenceFiles(directory)).filter(name => /^(snapshot|activity-|account-trades-)/.test(name) && name.endsWith('.json'))) {
  hashes[name] = createHash('sha256').update(await readFile(path.join(directory, name))).digest('hex');
}
await writeFile(path.join(directory, 'audit-result.json'), JSON.stringify({ summary, syntheticReceipts, results, evidenceSha256: hashes }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ phase: 'complete', ...summary }, null, 2));
