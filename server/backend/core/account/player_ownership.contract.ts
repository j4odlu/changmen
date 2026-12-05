import type * as boundary from "./player_ownership.js";
import * as implementation from "./player_ownership_guard.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const batch: (ids: readonly unknown[], userId: unknown, rows?: readonly boundary.PlayerOwnershipRow[]) => Promise<boundary.PlayersOwnershipResult> = implementation.assertPlayersOwnedByUser;
const single: (id: unknown, userId: unknown) => Promise<boundary.PlayerOwnershipResult> = implementation.assertPlayerOwnedByUser;
const snapshot: readonly boundary.PlayerOwnershipRow[] = [{ id: 7, ownerUserId: "owner", platformId: 1 }];
void [entry, reverse, batch, single, snapshot];
// @ts-expect-error Batch inputs at typed call sites are arrays of raw ID values.
implementation.assertPlayersOwnedByUser(7, "owner");
// @ts-expect-error Supplied snapshots are already-loaded row arrays, not promises.
implementation.assertPlayersOwnedByUser([7], "owner", Promise.resolve(snapshot));
// @ts-expect-error Failures cannot also expose an authorized player list.
const mixed: boundary.PlayersOwnershipResult = { ok: false, msg: "denied", players: [] };
// @ts-expect-error Ownership checks remain asynchronous.
const synchronous: (id: unknown, userId: unknown) => boundary.PlayerOwnershipResult = implementation.assertPlayerOwnedByUser;
void [mixed, synchronous];
