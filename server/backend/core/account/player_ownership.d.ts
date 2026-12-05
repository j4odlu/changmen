/** Source values retain existing comparisons and projection; this guard adds no coercion to row fields. */
export interface PlayerOwnershipRow {
  id?: unknown; playerId?: unknown; ownerUserId?: unknown;
  platformId?: unknown; platformName?: unknown; provider?: unknown; playerName?: unknown;
  credit?: unknown; totalBalance?: unknown; createdAt?: unknown; updatedAt?: unknown;
}
export interface OwnedPlayer {
  id: number; ownerUserId: unknown;
  platformId: unknown; platformName: unknown; provider: string; playerName: unknown;
  credit: unknown; totalBalance: unknown; createdAt: unknown; updatedAt: unknown;
}
export interface PlayerOwnershipFailure { ok: false; msg: string; player?: never; players?: never; }
export type PlayersOwnershipResult = { ok: true; players: OwnedPlayer[]; msg?: never } | PlayerOwnershipFailure;
export type PlayerOwnershipResult = { ok: true; player: OwnedPlayer | undefined; msg?: never } | PlayerOwnershipFailure;

export function assertPlayerOwnedByUser(playerId: unknown, userId: unknown): Promise<PlayerOwnershipResult>;
export function assertPlayersOwnedByUser(playerIds: readonly unknown[] | null | undefined, userId: unknown, snapshotRows?: readonly PlayerOwnershipRow[] | null): Promise<PlayersOwnershipResult>;
export function isPredictFunPlayerRow(player: Pick<PlayerOwnershipRow, "provider" | "platformName"> | null | undefined): boolean;
