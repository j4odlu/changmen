import { AUTO_REGISTER_PLATFORMS, autoRegisterTeams } from "../ops/auto_register_teams.ts";
import type { TeamRegistrationCandidate, TeamRegistrationResult, TeamRegistrationSnapshot } from "../types/team-registration.ts";
import type { MatcherRdsSnapshot } from "../types/snapshot-cache.ts";

const input = { TF: [{ SourceGameID: "1", HomeID: 0, Home: "Home", Teams: '[{"TeamID":"t"}]' }] } as const;
const snapshot: TeamRegistrationSnapshot = input;
const pending: Promise<TeamRegistrationResult> = autoRegisterTeams(snapshot);
const fromRds = (value: MatcherRdsSnapshot): Promise<TeamRegistrationResult> => autoRegisterTeams(value.matchesRaw);
autoRegisterTeams(null);
autoRegisterTeams(undefined);
// Exported platform configuration retains its existing mutable Set interface.
const names: Set<string> = AUTO_REGISTER_PLATFORMS;
const row: TeamRegistrationCandidate = { venue: "TF", venue_team_id: "0", venue_name: "Home", game: "cs2", source: "auto", confidence: 1 };
// @ts-expect-error Collected candidates do not allocate canonical team IDs.
row.gb_team_id = "allocated";
// @ts-expect-error Registration counts are numeric.
const invalid: TeamRegistrationResult = { scanned: "1", registered: 0 };
// @ts-expect-error A bucket must contain match rows, not a scalar game ID.
autoRegisterTeams({ TF: "1" });
// @ts-expect-error Snapshots have platform buckets, not a flat row array.
autoRegisterTeams([{ SourceGameID: "1" }]);
void [pending, fromRds, names, row, invalid];
