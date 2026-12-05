import type { PlatformMatchBuckets, PlatformMatchInput } from "../compose/normalize/types.ts";
import type { ClientMatchSnapshot, PlatformMatchesSnapshot, SnapshotObject, SnapshotPlatformMatch } from "./snapshot-cache.ts";
import type { TeamRegistrationResult } from "./team-registration.ts";

/** Array buckets are indexed by source ID; existing object buckets retain their references. */
export type NormalizedMatches<T extends PlatformMatchInput = PlatformMatchInput> = Record<string, Readonly<Record<string, T | null | undefined>>>;
type MatchRowInBucket<B> = B extends readonly (infer R)[] ? NonNullable<R>
  : B extends Readonly<Record<string, infer R>> ? NonNullable<R> : never;
export type MatchRowInBuckets<S extends PlatformMatchBuckets> = MatchRowInBucket<NonNullable<S[keyof S]>> & PlatformMatchInput;

export interface ComposerSnapshotBinding {
  readonly platform?: string | null;
  readonly Platform?: string | null;
  readonly source_match_id?: unknown;
  readonly SourceMatchID?: unknown;
}
export type ComposerSnapshotBindings = ReadonlyMap<unknown, readonly ComposerSnapshotBinding[] | null | undefined>;
export type ComposerPlatformOverrides = Readonly<Record<string, Readonly<Record<string, string>>>>;
export interface CanonicalNameSyncResult {
  updated: number;
  skipped: number;
  conflicts: number;
}
export interface LoadSnapshotOptions {
  registerTeams?: boolean;
}
export interface ComposerSnapshot {
  matches: NormalizedMatches<SnapshotPlatformMatch>;
  matchesRaw: PlatformMatchesSnapshot;
  bets: SnapshotObject;
  timers: SnapshotObject;
  clientRows: ClientMatchSnapshot["rows"];
  alignClientRows: ClientMatchSnapshot["rows"];
  clientMatchSnapshotVersion: string | null;
  clientMatchSnapshotScope: "all";
  platformOverrides: ComposerPlatformOverrides;
  platformBindingsByClientId: ComposerSnapshotBindings | null;
  teamReg: TeamRegistrationResult | null;
  nameSync: CanonicalNameSyncResult | null;
}
