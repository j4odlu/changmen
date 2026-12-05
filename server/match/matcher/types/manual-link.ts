import type { ClientMatchStub } from "@changmen/match-identity";

/** Raw HTTP values stay unknown until the existing service coercions run. */
export interface LinkClientInput { platform: unknown; sourceMatchId: unknown; clientMatchId: unknown; reversed?: unknown }
export interface LinkPlatformInput { platform: unknown; sourceMatchId: unknown; targetPlatform: unknown; targetMatchId: unknown; reversed?: unknown }
export interface LinkTeamSide { readonly platform?: unknown; readonly platformId?: unknown; readonly platformName?: unknown; readonly gameCode?: unknown }
export interface LinkTeamInput { a: unknown; b: unknown }
export interface RegisterTeamInput { platform: unknown; platformId: unknown; platformName: unknown; gameCode: unknown }
export interface SideOverrideInput { clientMatchId: unknown; platform: unknown; reversed: unknown }
export interface LinkPlatformRow {
  readonly platform: string;
  readonly source_match_id?: unknown;
  readonly source_game_id?: string | number | null;
  readonly SourceGameID?: string | number | null;
  readonly GameID?: string | number | null;
  readonly home?: unknown;
  readonly away?: unknown;
  readonly Home?: unknown;
  readonly Away?: unknown;
  readonly home_id?: unknown;
  readonly away_id?: unknown;
  readonly HomeID?: unknown;
  readonly AwayID?: unknown;
  readonly SourceHomeID?: unknown;
  readonly SourceAwayID?: unknown;
  readonly match_id?: unknown;
}
export interface LinkClientRow {
  readonly id?: unknown;
  readonly title?: string | null;
  readonly game?: unknown;
  readonly game_id?: unknown;
  readonly matchs?: Readonly<Record<string, unknown>> | null;
  readonly bets?: unknown;
  readonly [key: string]: unknown;
}
export type LinkPlatformIndex = Readonly<Record<string, LinkPlatformRow | null | undefined>>;
export interface CanonicalLinkTeam { readonly id: unknown; readonly gb_team_id?: unknown; readonly name?: unknown; readonly game?: unknown }
export interface LinkTeamMap { readonly gb_team_id?: unknown; readonly venue_name?: unknown; readonly game?: unknown }
export interface LinkTeamMapWrite { gb_team_id?: number; venue: string; venue_team_id: string; venue_name: string; game: unknown; source: string; confidence: number }
export type LinkMapWriteResult = { skipped: true; reason: "no_platform_id" } | { skipped: false; hasGbTeamId: boolean };
export interface LinkAlignment { mode: "aligned" | "reversed" | "ambiguous"; reversed: boolean | null; detail?: string }
export interface LinkTeamPlan { mode: "merge" | "same" | "reuse_one" | "new"; targetGb: number | null; loserGb: number | null; gbTeamIdAllocated: boolean }
export interface LegacyLinkError { readonly code?: unknown; readonly message?: unknown; readonly details?: unknown }
export type PairClientMatchStub = ClientMatchStub;
