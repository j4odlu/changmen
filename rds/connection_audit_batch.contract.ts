import { buildPgClientConfig, getDatabaseUrlCandidates, getResolvedDatabaseLabel, initDatabaseUrl } from "./resolve_database_url.js";
import { readPolymarketSellCashAuditSnapshot, readPolymarketHistoryAuditSnapshot, readSharedVenueAccountRows } from "./admin_maintenance.js";
import type { AuditQueryClient, AuditRow } from "./maintenance_audit_reader.ts";
import type { PgClientConfiguration } from "./database_connection_resolution.ts";
const config: PgClientConfiguration = buildPgClientConfig("synthetic", 2500);
const candidates: { explicit: string; internal: string; public: string } = getDatabaseUrlCandidates();
const label: string = getResolvedDatabaseLabel();
const resolved: Promise<string | null> = initDatabaseUrl();
const client: AuditQueryClient = { query: async () => ({ rows: [] }) };
const cash = readPolymarketSellCashAuditSnapshot(client, { since: 1, until: 2 });
const history = readPolymarketHistoryAuditSnapshot(client);
const shared: Promise<Record<string, unknown>[]> = readSharedVenueAccountRows();
const raw: AuditRow = { raw: { pmGtcExecutionId: "execution" } };
void [config, candidates, label, resolved, cash, history, shared, raw];
// @ts-expect-error the timeout must be numeric
buildPgClientConfig("synthetic", "2500");
// @ts-expect-error audit snapshots require asynchronous query results
readPolymarketHistoryAuditSnapshot({ query: () => ({ rows: [] }) });
// @ts-expect-error the bounded audit range uses numeric timestamps
readPolymarketSellCashAuditSnapshot(client, { since: "1", until: 2 });
