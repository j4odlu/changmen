import type { OptionalIdentityId } from "@changmen/match-identity/types";
import type { PlatformMatchInput } from "../compose/normalize/types.ts";

export interface SnapshotPlatformMatch extends PlatformMatchInput {
  source_match_id?: OptionalIdentityId;
  readonly [key: string]: unknown;
}
export type PlatformMatchesSnapshot = Record<string, (SnapshotPlatformMatch | null | undefined)[] | null | undefined>;
export type ReadonlyPlatformMatchesSnapshot = Readonly<Record<string, readonly (SnapshotPlatformMatch | null | undefined)[] | null | undefined>>;
export type SnapshotObject = Readonly<Record<string, unknown>>;
export interface SnapshotMeta {
  readonly count?: unknown;
  readonly marker?: unknown;
  readonly builtAt?: unknown;
  readonly linkedCount?: unknown;
  readonly linkedMarker?: unknown;
}
export interface PlatformCollectorMeta {
  readonly platformMatches?: SnapshotMeta | null;
  readonly platformBets?: SnapshotMeta | null;
  readonly liveTimers?: SnapshotMeta | null;
}
export interface ClientMatchSnapshot {
  readonly version: string;
  readonly rows: readonly Readonly<Record<string, unknown>>[];
}
export interface CollectorSnapshot {
  readonly hasMatches?: unknown;
  readonly hasBets?: unknown;
  readonly hasTimers?: unknown;
  readonly matchesRaw?: ReadonlyPlatformMatchesSnapshot | null;
  readonly bets?: SnapshotObject | null;
  readonly timers?: SnapshotObject | null;
}
export interface MatcherRdsSnapshot {
  matchesRaw: ReadonlyPlatformMatchesSnapshot;
  bets: SnapshotObject;
  timers: SnapshotObject;
  clientMatchVersion: string;
  clientRows: ClientMatchSnapshot["rows"];
  alignClientRows: ClientMatchSnapshot["rows"];
  hotCollector: { matches: boolean; bets: boolean; timers: boolean };
}
export interface SnapshotBinding {
  readonly platform: string;
  readonly source_match_id: OptionalIdentityId;
}
export interface SnapshotCacheStat {
  key: string;
  hits: number;
  ageSec: number;
  approxJsonBytes: number;
}
export interface SnapshotCacheEntry {
  sig: string;
  value: unknown;
  hits: number;
  loadedAt: number;
}
