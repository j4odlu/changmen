import type { PlatformMatchBuckets, PlatformMatchInput } from "../compose/normalize/types.ts";

export interface TeamRegistrationMatchInput extends PlatformMatchInput {
  readonly source_game_id?: unknown;
  readonly Teams?: unknown;
  readonly teams?: unknown;
}

export interface TeamRegistrationTeamInput {
  readonly GameID?: unknown;
  readonly game_id?: unknown;
  readonly gameId?: unknown;
  readonly TeamID?: unknown;
  readonly team_id?: unknown;
  readonly teamId?: unknown;
  readonly id?: unknown;
  readonly Name?: unknown;
  readonly name?: unknown;
  readonly TeamName?: unknown;
  readonly team_name?: unknown;
}

export type TeamRegistrationSnapshot = PlatformMatchBuckets<TeamRegistrationMatchInput>;

export interface TeamRegistrationCandidate {
  venue: string;
  platform?: string;
  venue_team_id: string;
  venue_name: string;
  game: string;
  source: "auto";
  confidence: number;
}

export interface TeamRegistrationResult {
  scanned: number;
  registered: number;
}
