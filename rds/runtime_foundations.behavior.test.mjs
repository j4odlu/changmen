import { expect, test, vi } from "vitest";
import { createVersionedSnapshotCache } from "./versioned_snapshot_cache.js";
import { buildVenueAccountKey, buildVenueAccountKeyFromRecord, isVenueAccountKeyUniqueViolation, VenueAccountKeyConflictError, venueAccountKeyConflictMessage } from "./venue_account_key.js";

test("account member identity takes precedence without reading credential objects", () => {
  const unused = { toString() { throw Error("credentials must not be inspected"); } };
  expect(buildVenueAccountKey({ provider: " PB ", venueMemberId: 47, gateway: unused, token: unused })).toBe("pb:member:47");
});
test("record alias fallback remains nullish and preserves empty primary fields", () => {
  expect(buildVenueAccountKeyFromRecord({ provider: "", Provider: "PB", venueId: 47 })).toBe("");
  expect(buildVenueAccountKeyFromRecord({ provider: null, Provider: "PB", venueMemberId: "", venueId: 47 })).toBe("");
  expect(buildVenueAccountKeyFromRecord({ Provider: "PB", VenueId: 47 })).toBe("pb:member:47");
});
test("account token case remains significant while gateway normalization is unchanged", () => {
  const base = { provider: "PB", gateway: "HTTPS://EXAMPLE.INVALID///", token: " token " };
  expect(buildVenueAccountKey(base)).toBe(buildVenueAccountKey({ ...base, gateway: "https://example.invalid", token: "token" }));
  expect(buildVenueAccountKey(base)).not.toBe(buildVenueAccountKey({ ...base, token: "TOKEN" }));
});
test.each([null, undefined, 47, "raw", false])("non-record input %s retains the empty fingerprint", value => { expect(buildVenueAccountKeyFromRecord(value)).toBe(""); });
test.each([{ code: 23505, detail: "venue_account_key" }, { code: "23505", constraint: "other" }, null])("unique violation predicate keeps strict code and hint checks: %o", error => { expect(isVenueAccountKeyUniqueViolation(error)).toBe(false); });
test("unique violation reads no diagnostic fields when the code is unrelated", () => {
  expect(isVenueAccountKeyUniqueViolation({ code: "other", get message() { throw Error("must short circuit"); } })).toBe(false);
  expect(isVenueAccountKeyUniqueViolation(Object.create({ code: "23505", detail: "VENUE_ACCOUNT_KEY" }))).toBe(true);
});
test("conflict error preserves the raw details reference and property descriptors", () => {
  const details = { owner: 47 }, error = new VenueAccountKeyConflictError("occupied", details);
  expect(error).toBeInstanceOf(Error); expect(error.details).toBe(details); expect(error.name).toBe("VenueAccountKeyConflictError");
  expect(Object.getOwnPropertyDescriptor(error, "details")).toEqual({ value: details, writable: true, enumerable: true, configurable: true });
});
test("soft-deleted conflict detection retains zero timestamps and exact boolean checks", () => {
  expect(venueAccountKeyConflictMessage({ id: 1, ownerUserId: 47, deletedAt: 0 })).toContain("已删除");
  expect(venueAccountKeyConflictMessage({ id: 1, ownerUserId: 47, deleted: 1 })).not.toContain("已删除");
});
test("cache load and peek give independent deep copies without changing rows or version", async () => {
  const snapshot = { version: 47, rows: [{ nested: { amount: 2 } }] }, cache = createVersionedSnapshotCache({ readMeta: async () => ({ version: 47 }), readSnapshot: async () => snapshot });
  const one = await cache.load(), two = await cache.load(); one.rows[0].nested.amount = 99;
  expect(two.rows[0].nested.amount).toBe(2); expect(snapshot.rows[0].nested.amount).toBe(2); expect(cache.stats().version).toBe(47);
});
test("the exact age boundary triggers a fresh snapshot read", async () => {
  let time = 0; const readSnapshot = vi.fn(async () => ({ version: "same", rows: [] }));
  const cache = createVersionedSnapshotCache({ readMeta: async () => ({ version: "same" }), readSnapshot, now: () => time, maxAgeMs: 10 });
  await cache.load(); time = 9; await cache.load(); expect(readSnapshot).toHaveBeenCalledTimes(1);
  time = 10; await cache.load(); expect(readSnapshot).toHaveBeenCalledTimes(2);
});
test.each([{ version: "v", rows: null }, { version: "", rows: [] }, { version: 0, rows: [] }])("malformed snapshots %o retain the original rejection", async snapshot => {
  const cache = createVersionedSnapshotCache({ readMeta: async () => null, readSnapshot: async () => snapshot });
  await expect(cache.load()).rejects.toThrow("Invalid client match snapshot"); expect(cache.peek()).toBeNull();
});
test("failed metadata reads reject all waiters and a later load retries", async () => {
  const failure = { synthetic: "metadata" }, readMeta = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(null), readSnapshot = vi.fn(async () => ({ version: "v", rows: [] }));
  const cache = createVersionedSnapshotCache({ readMeta, readSnapshot }), one = cache.load(), two = cache.load();
  await expect(one).rejects.toBe(failure); await expect(two).rejects.toBe(failure); expect(readSnapshot).not.toHaveBeenCalled();
  expect(await cache.load()).toEqual({ version: "v", rows: [] }); expect(readMeta).toHaveBeenCalledTimes(2);
});
test("uncloneable snapshot values preserve the structuredClone rejection", async () => {
  const cache = createVersionedSnapshotCache({ readMeta: async () => null, readSnapshot: async () => ({ version: "v", rows: [{ callback() {} }] }) });
  await expect(cache.load()).rejects.toMatchObject({ name: "DataCloneError" }); expect(cache.peek()).toBeNull();
});
