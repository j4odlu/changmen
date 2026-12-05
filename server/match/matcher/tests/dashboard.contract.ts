import { boundClientMatchId, clientMatchWithPmStatus, computeRecommendations, dashboardRowsFromSnapshot, fetchMatcherDashboard, fetchMatcherHiddenClientMatches, getMatcherStatus, summarizeMatcherDashboard } from "../ui/matcher_data.ts";
import type { DashboardClientRow, DashboardPlatformRow, DashboardSummary, MatcherDashboard } from "../types/dashboard.ts";

const metadata = { marker: true };
const client = clientMatchWithPmStatus({ id: "7", start_time: "1800000000", metadata });
const sameMetadata: typeof metadata = client.metadata;
const epoch: number = client.start_time;
const rows = [{ platform: "OB", source_match_id: "o", metadata }];
const recommendations = computeRecommendations(rows);
const sourceMetadata: typeof metadata | undefined = recommendations[0]?.matches[0]?.metadata;
const id: number | null = boundClientMatchId({ bound_client_match_id: "7", match_id: null });
const sources: DashboardPlatformRow[] = dashboardRowsFromSnapshot({}, []);
const summary: DashboardSummary = summarizeMatcherDashboard({ platforms: { OB: sources }, clientMatches: [client] });
const dashboard: Promise<MatcherDashboard> = fetchMatcherDashboard();
const hidden = fetchMatcherHiddenClientMatches({ startFrom: "1800000000000", startTo: 1800000001000 });
async function inspect() {
  const result = await hidden;
  const count: number = result.hiddenClientMatchFilteredCount;
  const clients: DashboardClientRow[] = result.hiddenClientMatches;
  const status = await getMatcherStatus();
  const running: boolean = status.processRunning;
  void [count, clients, running];
}
// @ts-expect-error Normalized timestamps are numeric.
const textEpoch: string = client.start_time;
// @ts-expect-error Recommendations require platform-bearing source rows.
computeRecommendations([{ source_match_id: "o" }]);
// @ts-expect-error Platform rows stay grouped as arrays.
summarizeMatcherDashboard({ platforms: { OB: { platform: "OB" } } });
void [sameMetadata, epoch, sourceMetadata, id, summary, dashboard, inspect, textEpoch];
