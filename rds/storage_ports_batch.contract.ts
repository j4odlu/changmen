import { fetchPmSubmissionLogs } from "./rds/pm_submission_store.js";
import { fetchPmPrematchPrices, writePmPrematchPrices } from "./rds/pm_prematch_store.js";
import { createValueSignalDashboardReader } from "./rds/value_signals_store.js";
import { resolveVenueTeamIdColumn, readVenueTeamId } from "./rds/team_venue_maps_cols.js";
import { syncPmGtcSettledOrderFinancials } from "./rds/orderModes/gtc/pm_gtc_settlement.js";
const logs = fetchPmSubmissionLogs(7, "synthetic");
const prices: Promise<Record<string, unknown>> = fetchPmPrematchPrices(["a", 0, null]);
const column: Promise<"venue_team_id" | "venue_id"> = resolveVenueTeamIdColumn({ query: async () => ({ rows: [] }) });
const id: string = readVenueTeamId({ venue_team_id: 0 });
const dashboard: Promise<{ dbAvailable: boolean }> = createValueSignalDashboardReader()();
const settled = syncPmGtcSettledOrderFinancials({ query: async () => ({ rows: [] }) }, 7, 9, "ORDER", "execution");
void [logs, prices, column, id, dashboard, settled];
// @ts-expect-error record batches must be arrays
writePmPrematchPrices({});
// @ts-expect-error raw snapshots are not guaranteed to be strings
const raw: Promise<Record<string, string>> = fetchPmPrematchPrices([]);
// @ts-expect-error settlement uses an asynchronous rows query port
syncPmGtcSettledOrderFinancials({ query: () => ({ rows: [] }) }, 7, 9, "ORDER", "execution");
void raw;
