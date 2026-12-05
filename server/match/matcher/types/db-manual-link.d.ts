/** Existing DB ports; statements and transaction ownership stay in @changmen/db. */
declare module "@changmen/db" {
  export function fetchPlatformMatchRow(platform: unknown, sourceMatchId: unknown): Promise<import("./manual-link.ts").LinkPlatformRow | null>;
  export function fetchClientMatchRow(id: number, columns?: string): Promise<import("./manual-link.ts").LinkClientRow | null>;
  export function fetchPlatformMatchesHomeAway(): Promise<readonly import("./manual-link.ts").LinkPlatformRow[] | null>;
  export function nextManualGbTeamId(): Promise<number>;
  export function updateCanonicalTeamById(id: unknown, patch: { gb_team_id: number | null; updated_by: string }): Promise<import("./manual-link.ts").CanonicalLinkTeam | null>;
  export function fetchCanonicalTeamExact(game: unknown, name: string): Promise<import("./manual-link.ts").CanonicalLinkTeam | null>;
  export function findCanonicalTeamByNormalizedName(game: unknown, norm: string): Promise<import("./manual-link.ts").CanonicalLinkTeam | null>;
  export function insertCanonicalTeam(row: { gb_team_id: number | null; game: unknown; name: string; updated_by: string }): Promise<import("./manual-link.ts").CanonicalLinkTeam>;
  export function getClientMatchIdAdapter(): import("@changmen/match-identity").ClientMatchIdentityAdapter;
  export function setPlatformMatchId(platform: string, sourceMatchId: unknown, cmId: number, options: { force: true }): Promise<unknown>;
  export function patchClientMatchMatchs(cmId: number, additions: Readonly<Record<string, string>>): Promise<{ matchs: Readonly<Record<string, unknown>> }>;
  export function setClientMatchPlatformSideOverride(cmId: number, platform: string, mode: string): Promise<{ mode: string }>;
  export function fetchTeamPlatformMap(platform: unknown, platformId: unknown): Promise<import("./manual-link.ts").LinkTeamMap | null>;
  export function upsertTeamPlatformMaps(rows: readonly import("./manual-link.ts").LinkTeamMapWrite[]): Promise<void>;
  export function countTeamMapsForGbId(id: number): Promise<number>;
  export function reassignGbTeamId(fromId: number, toId: number): Promise<number>;
}
