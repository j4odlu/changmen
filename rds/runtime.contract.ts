import { buildVenueAccountKey, buildVenueAccountKeyFromRecord, VenueAccountKeyConflictError } from "./venue_account_key.js";
import { createVersionedSnapshotCache } from "./versioned_snapshot_cache.js";

declare const untrusted: unknown;
const direct: string = buildVenueAccountKey({ provider: untrusted, venueMemberId: 47 });
const fromRecord: string = buildVenueAccountKeyFromRecord(untrusted);
const error = new VenueAccountKeyConflictError("occupied", untrusted);
const details: unknown = error.details;
const cache = createVersionedSnapshotCache({ readMeta: () => ({ version: 47 }), readSnapshot: async () => ({ version: 47, rows: [{ id: 1, amount: 2 }] }) });
const snapshot = await cache.load();
if (snapshot) {
  const amount: number = snapshot.rows[0]!.amount;
  // @ts-expect-error row shape is inferred from the snapshot reader
  const title: string = snapshot.rows[0]!.title;
  void [amount, title];
}
// @ts-expect-error snapshot readers must return rows as an array
createVersionedSnapshotCache({ readMeta: () => null, readSnapshot: () => ({ version: "v", rows: 47 }) });
// @ts-expect-error a cold or invalidated cache can return null
const nonNull: { rows: unknown[] } = await cache.load();
// @ts-expect-error conflict details retain the caller's original untrusted value
const owner: string = error.details.owner;
void [direct, fromRecord, details, nonNull, owner];
