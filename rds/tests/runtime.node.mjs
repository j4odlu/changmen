import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";
import * as fingerprint from "../venue_account_fingerprint.ts";
import * as accountEntry from "../venue_account_key.js";
import { createVersionedSnapshotCache } from "../versioned_snapshot_cache_runtime.ts";
import { createVersionedSnapshotCache as cacheEntry } from "../versioned_snapshot_cache.js";

const require = createRequire(import.meta.url);
test("RDS native runtime shares ESM CommonJS and public facade identities", () => {
  for (const name of Object.keys(fingerprint)) {
    assert.equal(fingerprint[name], accountEntry[name]);
    assert.equal(fingerprint[name], require("../venue_account_fingerprint.ts")[name]);
    assert.equal(fingerprint[name], require("@changmen/db/venue_account_key.js")[name]);
  }
  assert.equal(createVersionedSnapshotCache, cacheEntry);
  assert.equal(createVersionedSnapshotCache, require("../versioned_snapshot_cache_runtime.ts").createVersionedSnapshotCache);
  const details = { synthetic: "reference" }, error = new fingerprint.VenueAccountKeyConflictError("occupied", details);
  assert(error instanceof accountEntry.VenueAccountKeyConflictError);
  assert(error instanceof Error); assert.equal(error.details, details);
  assert.deepEqual(Object.getOwnPropertyDescriptor(error, "details"), { value: details, writable: true, enumerable: true, configurable: true });
  assert.equal(fingerprint.buildVenueAccountKey({ provider: "PB", venueMemberId: 47 }), "pb:member:47");
});

test("native versioned cache fences in-flight snapshots and clones delivered values", async () => {
  let release, entered;
  const started = new Promise(done => { entered = done; }), old = new Promise(done => { release = done; });
  let reads = 0;
  const cache = createVersionedSnapshotCache({ readMeta: async () => ({ version: "new" }), readSnapshot: () => ++reads === 1 ? (entered(), old) : { version: "new", rows: [{ amount: 2 }] } });
  const one = cache.load(), two = cache.load(); await started;
  cache.invalidate(); release({ version: "old", rows: [{ amount: 1 }] });
  const [first, second] = await Promise.all([one, two]);
  assert.equal(reads, 2); assert.equal(first.version, "new"); assert.equal(second.version, "new");
  first.rows[0].amount = 99; assert.equal(second.rows[0].amount, 2); assert.equal(cache.peek().rows[0].amount, 2);
  cache.invalidate(); assert.equal(cache.peek(), null); assert.equal(cache.stats().generation, 2);
});

test("RDS strict gate covers native production sources and rejects injected type errors", () => {
  const root = fileURLToPath(new URL("../", import.meta.url)), configFile = path.join(root, "tsconfig.json"), raw = ts.readConfigFile(configFile, ts.sys.readFile);
  assert.equal(raw.error, undefined);
  const config = ts.parseJsonConfigFileContent(raw.config, ts.sys, root); assert.deepEqual(config.errors, []);
  for (const key of ["strict", "noEmit", "erasableSyntaxOnly", "verbatimModuleSyntax"]) assert.equal(config.options[key], true);
  assert.equal(config.options.skipLibCheck, false); assert.notEqual(config.options.allowJs, true);
  const production = fs.readdirSync(root).filter(file => file.endsWith(".ts") && !file.endsWith(".d.ts") && !file.endsWith(".contract.ts"));
  const roots = new Set(config.fileNames.map(file => path.resolve(file)));
  for (const file of production) assert(roots.has(path.join(root, file)));
  const program = ts.createProgram(config.fileNames, config.options); assert.deepEqual(ts.getPreEmitDiagnostics(program), []);
  assert(!program.getSourceFiles().some(file => /[/\\](?:server[/\\]backend|client[/\\]web)[/\\]/.test(file.fileName)));
  for (const file of production) {
    const target = path.join(root, file), host = ts.createCompilerHost(config.options), originalRead = host.readFile;
    host.readFile = name => { const text = originalRead(name); return path.resolve(name) === target ? text + '\nconst __negativeProbe: boolean = "must fail";\n' : text; };
    assert(ts.getPreEmitDiagnostics(ts.createProgram(config.fileNames, config.options, host)).some(item => item.code === 2322 && item.file && path.resolve(item.file.fileName) === target));
  }
});

test("native player account projection preserves facade identity and raw credential references", async () => {
  const native = await import("../player_account_projection.ts"), facade = await import("../player_account_record.js");
  assert.deepEqual(Object.keys(native).sort(), ["accountRecordToPlayerPatch", "mergeJsonbAccountIntoPlayerPatch", "playerRowToAccountRecord", "readVenueMemberIdFromRecord"]);
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../player_account_projection.ts")[name]);
    assert.equal(native[name], require("../player_account_record.js")[name]);
  }
  const token = { synthetic: "credential" }, rateConfig = { percent: 1 }, symbol = Symbol("extra");
  const row = { id: 47, platformId: 12, platformName: "platform", playerName: "player", provider: "PB", updatedAt: 1000, accountData: { token, rateConfig, accountId: 999, Balance: 99, venueId: "47", [symbol]: "keep" } };
  const saved = structuredClone({ ...row, accountData: { ...row.accountData, [symbol]: undefined } }), wire = native.playerRowToAccountRecord(row);
  assert.equal(wire.accountId, 47); assert.equal(wire.token, token); assert.equal(wire.rateConfig, rateConfig);
  assert.equal(wire[symbol], "keep"); assert(!Object.hasOwn(wire, "Balance"));
  const patch = native.accountRecordToPlayerPatch(wire);
  assert.equal(patch.venueAccountKey, "pb:member:47"); assert.equal(patch.accountData.token, token); assert.equal(patch.accountData.rateConfig, rateConfig);
  assert.equal(patch.accountData[symbol], "keep"); assert.equal(patch.updatedAt, 1000);
  const merged = native.mergeJsonbAccountIntoPlayerPatch({ accountId: 99, token: undefined }, row);
  assert.equal(merged.playerId, 99); assert(Object.hasOwn(merged.accountData, "token")); assert.equal(merged.accountData.token, undefined);
  assert.deepEqual({ ...row, accountData: { ...row.accountData, [symbol]: undefined } }, { ...saved, accountData: { ...saved.accountData, [symbol]: undefined } });
});

test("native order link rules share public ESM CommonJS identities and binding guards", async () => {
  const native = await import("../order_link_rules.ts"), facade = await import("../order_link_filter.js");
  const publicEntry = await import("@changmen/db/order_link_filter.js");
  assert.deepEqual(Object.keys(facade), Object.keys(native));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], publicEntry[name]);
    assert.equal(native[name], require("../order_link_rules.ts")[name]);
    assert.equal(native[name], require("@changmen/db/order_link_filter.js")[name]);
  }
  const at = 1_792_680_000_123, inherited = at - 600000;
  assert.equal(native.shouldAllowOrderBind({ link: at - 1, create_at: at }, inherited), true);
  assert.equal(native.shouldFireOrderBoundHook({ link: at - 1, create_at: at }, inherited), true);
  assert.equal(native.shouldAllowOrderBind({ link: at + 1, create_at: at }, inherited), false);
  assert.equal(native.orderLinkSortKey(-(native.LOW_ODDS_LINK_BASE + at)), at);
  assert.equal(native.isSameOrderMatchMap({ Match: "B vs A", Bet: "Map 2" }, { match: "A vs B", bet: "[地图2]" }), true);
});

test("native bet log attribution shares ESM CommonJS facades and preserves raw payload identity", async () => {
  const native = await import("../bet_log_attribution.ts"), facade = await import("../order_changmen_bet.js");
  assert.deepEqual(Object.keys(native), Object.keys(facade));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../bet_log_attribution.ts")[name]);
    assert.equal(native[name], require("../order_changmen_bet.js")[name]);
  }
  const at = 1_792_680_000_123, payload = { result: { orderId: "synthetic-1" }, options: { betMoney: 999 } };
  assert.equal(native.parseBetLogData(payload), payload);
  assert.equal(native.matchChangmenBetFromLogs({ order_id: "synthetic-1", provider: "PB", create_at: at, bet_money: 60 }, [{ title: "[PB] 下注 => true", create_at: at, data: payload }]), true);
  assert.deepEqual(native.betLogWindowForOrders([{ create_at: at }]), { fromMs: at - 300000, toMs: at + 60000 });
});

test("native GTC persistence projections share facade identities and preserve query lock parameters", async () => {
  for (const [nativePath, entry] of [["gtc_financial_projection", "pm_gtc_financial"], ["gtc_snapshot_projection", "pm_gtc_order_snapshot"], ["gtc_result_identity_reader", "pm_gtc_result_identity"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/orderModes/gtc/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/orderModes/gtc/${entry}.js`)[name]);
    }
  }
  const { readGtcResultIdentity } = await import("../gtc_result_identity_reader.ts"), calls = [];
  const client = { async query(sql, params) { calls.push([sql, params]); return { rows: [{ provider: "Polymarket", raw: { pmGtcResultRevision: 0, pmGtcExecutionId: "execution" } }] }; } };
  assert.equal(await readGtcResultIdentity(client, { provider: "Polymarket", user_id: 7, player_id: 9, order_id: "ORIGINAL", raw: { pmGtcExecutionId: "execution" } }), true);
  assert.deepEqual(calls, [["SELECT provider,raw FROM orders WHERE user_id=$1 AND player_id=$2\n    AND lower(order_id)=lower($3) FOR UPDATE", [7, 9, "original"]]]);
});

test("native GTC cash ledger shares ESM CommonJS identities and retains cash and event precision", async () => {
  const native = await import("../gtc_cash_ledger.ts"), facade = await import("../rds/orderModes/gtc/pm_gtc_ledger.js");
  assert.deepEqual(Object.keys(native), Object.keys(facade));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../gtc_cash_ledger.ts")[name]);
    assert.equal(native[name], require("../rds/orderModes/gtc/pm_gtc_ledger.js")[name]);
  }
  const row = { bet_money: 33.915, raw: { pmGtcExecutionId: "synthetic", pmGtcBuyShares: 10, pmGtcBuyCost: 5.1, pmAttributedSellShares: 4, pmSellProceeds: 2.4 } };
  const result = native.gtcOrderLedger(row);
  assert.equal(result.money, 2.394); assert.equal(result.raw.pmStakeUsdc, 3.06);
  assert.equal(native.gtcSellRowEvent({ order_id: "sell", bet_money: 15.96, raw: { pmSide: "sell", pmShares: 4 } }).proceeds, 2.4);
  assert.deepEqual(native.mergeGtcSellEvents({ positionEvents: { sells: [{ id: "A", shares: 2, proceeds: 1 }] } }, { positionEvents: { sells: [{ id: "a", shares: 1, proceeds: 9 }] } }).sells, [{ id: "A", shares: 2, proceeds: 1 }]);
});

test("native batched storage foundations share ESM CommonJS identity and preserve data contracts", async () => {
  for (const [nativePath, entry] of [["order_storage_tools", "native_orders"], ["local_date_bounds", "time_bounds"], ["session_connection_retry", "connection_retry"], ["jwt_codec", "jwt"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/${entry}.js`)[name]);
    }
  }
  const jwt = await import("../jwt_codec.ts"), secret = "synthetic-local-test-only";
  const token = jwt.signJwt({ sub: "synthetic" }, secret, 60);
  assert.equal(jwt.verifyJwt(token, secret).sub, "synthetic");
  assert.equal(jwt.verifyJwt(token, "wrong"), null);
  const { querySessionWithReconnect } = await import("../session_connection_retry.ts"), result = { rows: [{ id: 1 }] }, values = [1];
  assert.equal(await querySessionWithReconnect({ async query(sql, params) { assert.equal(sql, "SELECT 1"); assert.equal(params, values); return result; } }, "SELECT 1", values, "test"), result);
});

test("native storage port batch shares ESM CommonJS identity and uses only injected query ports", async () => {
  for (const [nativePath, entry] of [["pm_submission_reader", "pm_submission_store"], ["pm_prematch_persistence", "pm_prematch_store"], ["value_signal_dashboard_reader", "value_signals_store"], ["team_venue_column_reader", "team_venue_maps_cols"], ["gtc_settlement_writer", "orderModes/gtc/pm_gtc_settlement"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/${entry}.js`)[name]);
    }
  }
  const { resolveVenueTeamIdColumn, readVenueTeamId } = await import("../team_venue_column_reader.ts");
  assert.equal(await resolveVenueTeamIdColumn({ async query() { return { rows: [{ column_name: "venue_team_id" }] }; } }), "venue_team_id");
  assert.equal(readVenueTeamId({ venue_team_id: 0, venue_id: "legacy" }), "0");
  const { syncPmGtcSettledOrderFinancials } = await import("../gtc_settlement_writer.ts"), calls = [];
  assert.deepEqual(await syncPmGtcSettledOrderFinancials({ async query(sql, params) { calls.push([sql, params]); return { rows: [] }; } }, 7, 9, "ORDER", "execution"), []);
  assert.equal(calls.length, 1); assert.match(calls[0][0], /FOR UPDATE/); assert.deepEqual(calls[0][1], [7, 9, "ORDER", "execution"]);
});

test("native order history batch shares ESM CommonJS identity and preserves pre-query guards", async () => {
  for (const [nativePath, entry] of [["gtc_client_history_reader", "orderModes/gtc/pm_gtc_client_import"], ["order_execution_page_reader", "orderModes/read"], ["order_observation_persistence", "order_observation_store"], ["money_log_persistence", "money_log_store"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/${entry}.js`)[name]);
    }
  }
  const money = await import("../money_log_persistence.ts");
  assert.equal(await money.upsertMoneyLog(null), null);
  assert.equal(await money.fetchMoneyLogById("invalid", 7), null);
  assert.deepEqual(await money.fetchMoneyLogsByPlayer("invalid", 7), []);
  assert.equal(await money.deleteMoneyLogById(0, 7), false);
  assert.equal(await money.deleteMoneyLogsByPlayer(9, ""), false);
});

test("native admin and runtime batch shares ESM CommonJS identity and schema cache", async () => {
  for (const [nativePath, entry] of [["stale_archive_runtime", "archive_stale"], ["database_schema_observer", "runtime_schema"], ["database_mode_runtime", "db_script"], ["managed_user_persistence", "rds/admin_users_store"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../${entry}.js`)[name]);
    }
  }
  const archive = await import("../stale_archive_runtime.ts");
  assert.deepEqual(archive.resolveArchiveSpecs("client"), { deleteSpecs: [], archiveSpecs: [] });
  assert.equal(archive.getArchiveCutoffMs(3_600_100), 100);
  const { createDatabaseSchemaObserver } = await import("../database_schema_observer.ts");
  let reads = 0; const read = createDatabaseSchemaObserver({ pool: () => ({ async query(config) { reads++; assert.equal(config.query_timeout, 1500); return { rows: [] }; } }), now: () => 1 });
  const first = await read(); assert.equal(first.status, "observed"); assert.equal(await read(), first); assert.equal(reads, 1);
});

test("native GTC transaction writers share ESM CommonJS identity and empty batch guards", async () => {
  for (const [nativePath, entry] of [["gtc_confirmed_result_persistence", "pm_gtc_results"], ["gtc_order_batch_persistence", "pm_gtc_orders_store"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/orderModes/gtc/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/orderModes/gtc/${entry}.js`)[name]);
    }
  }
  const writer = await import("../gtc_order_batch_persistence.ts");
  assert.equal(await writer.upsertPmGtcOrders([]), false);
  assert.deepEqual(await writer._rdsUpsertOrders({ connect() { throw Error("must not connect"); } }, []), []);
});

test("native GTC execution persistence shares ESM CommonJS identity and guards before database reads", async () => {
  const native = await import("../gtc_execution_persistence.ts"), facade = await import("../rds/orderModes/gtc/pm_gtc_store.js");
  assert.deepEqual(Object.keys(native), ["createPmGtc", "listPmGtc", "listPmGtcByIds", "mutatePmGtc"]);
  assert.deepEqual(Object.keys(native), Object.keys(facade));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../gtc_execution_persistence.ts")[name]);
    assert.equal(native[name], require("../rds/orderModes/gtc/pm_gtc_store.js")[name]);
  }
  assert.deepEqual(await native.listPmGtcByIds("owner", []), []);
  await assert.rejects(native.listPmGtc("owner", "42"), /盘口 ID/);
  await assert.rejects(native.listPmGtcByIds("owner", [""]), /执行身份/);
});

test("native session and certificate stores share ESM CommonJS identity and validation guards", async () => {
  for (const [nativePath, entry] of [["auth_session_persistence", "auth_session_store"], ["client_certificate_persistence", "client_certificate_store"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../rds/${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../rds/${entry}.js`)[name]);
    }
  }
  const sessions = await import("../auth_session_persistence.ts"), certs = await import("../client_certificate_persistence.ts");
  assert.equal(sessions.isOpaqueRefreshToken("bad"), false);
  assert.equal(await sessions.getBrowserSession("bad"), null);
  assert.deepEqual(await sessions.rotateOpaqueRefreshToken("bad"), { invalid: true });
  await assert.rejects(certs.updateClientCertificateLabel("synthetic", 123, "actor"), error => error.status === 400);
  await assert.rejects(certs.revokeClientCertificates(["bad"], "actor", "reason"), error => error.status === 400);
});

test("native auth identity storage shares ESM CommonJS identities and invalid-token guards", async () => {
  const native = await import("../auth_identity_persistence.ts"), facade = await import("../rds/auth_store.js");
  assert.deepEqual(Object.keys(native), Object.keys(facade));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../auth_identity_persistence.ts")[name]);
    assert.equal(native[name], require("../rds/auth_store.js")[name]);
  }
  assert.equal(await native.authGetUser(null), null);
  assert.equal(native.authPeekAccessToken(null), null);
  const status = await native.authGetUserStatus(null);
  assert(["JWT_DISABLED", "AUTH_REQUIRED"].includes(status.code));
  assert.equal(typeof native.isAuthConfigured(), "boolean");
});

test("native profile persistence shares public ESM and CommonJS identities", async () => {
  const native = await import("../profile_persistence.ts"), facade = await import("../rds/profile_store.js");
  assert.deepEqual(Object.keys(native), Object.keys(facade));
  for (const name of Object.keys(native)) {
    assert.equal(native[name], facade[name]);
    assert.equal(native[name], require("../profile_persistence.ts")[name]);
    assert.equal(native[name], require("../rds/profile_store.js")[name]);
  }
  assert.equal(typeof native.hasProfileMetadataStorage(), "boolean");
});

test("native connection configuration and read-only audits share ESM CommonJS identity", async () => {
  for (const [nativePath, entry] of [["database_connection_resolution", "resolve_database_url"], ["maintenance_audit_reader", "admin_maintenance"]]) {
    const native = await import(`../${nativePath}.ts`), facade = await import(`../${entry}.js`);
    assert.deepEqual(Object.keys(native), Object.keys(facade));
    for (const name of Object.keys(native)) {
      assert.equal(native[name], facade[name]);
      assert.equal(native[name], require(`../${nativePath}.ts`)[name]);
      assert.equal(native[name], require(`../${entry}.js`)[name]);
    }
  }
  const config = await import("../database_connection_resolution.ts"), audits = await import("../maintenance_audit_reader.ts");
  assert.equal(config.buildPgClientConfig("synthetic", 123).connectionTimeoutMillis, 123);
  await assert.rejects(audits.readPolymarketHistoryAuditSnapshot(null), /dedicated audit client/);
  await assert.rejects(audits.readPolymarketSellCashAuditSnapshot({ query() { throw Error("must not query"); } }, { since: 2, until: 1 }), /bounded monthly range/);
});
