import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { accountRecordToPlayerPatch, mergeJsonbAccountIntoPlayerPatch, playerRowToAccountRecord, readVenueMemberIdFromRecord } from "./player_account_record.js";

const clock = 1790000000000;
beforeEach(() => { vi.spyOn(Date, "now").mockReturnValue(clock); });
afterEach(() => { vi.restoreAllMocks(); });
const row = () => ({ id: 47, platformId: 12, platformName: "platform", playerName: "player", provider: "PB", credit: 2, totalBalance: 3, updatedAt: 4, accountData: { token: "synthetic-token", gateway: "https://example.invalid" } });

test("balance success time persists in account_data and is not replaced by the row update/deletion time", () => {
  const balanceUpdatedAt = 1790000000000;
  const patch = accountRecordToPlayerPatch({ accountId: 47, balance: 3, updateTime: balanceUpdatedAt + 1000, balanceUpdatedAt });
  expect(patch.accountData.balanceUpdatedAt).toBe(balanceUpdatedAt);
  expect(playerRowToAccountRecord({ ...row(), updatedAt: balanceUpdatedAt + 2000, accountData: patch.accountData }).balanceUpdatedAt).toBe(balanceUpdatedAt);
  expect(playerRowToAccountRecord(row())).not.toHaveProperty("balanceUpdatedAt");
});

test("deletion audit metadata cannot be supplied by ACCOUNT or exposed in its wire projection", () => {
  expect(accountRecordToPlayerPatch({ accountId: 47, _deletion: { kind: "loss", at: 4 } }).accountData).not.toHaveProperty("_deletion");
  expect(playerRowToAccountRecord({ ...row(), accountData: { _deletion: { kind: "loss", at: 4 } } })).not.toHaveProperty("_deletion");
});

test.each([null, undefined, false, 0, ""])("falsy stored row %s remains null", value => { expect(playerRowToAccountRecord(value)).toBeNull(); });
test.each([{ venueMemberId: 0, venueId: 47 }, { venueMemberId: "", venueId: 47 }, { venueMemberId: false, venueId: 47 }])("member identity retains nullish alias precedence: %o", record => { expect(readVenueMemberIdFromRecord(record)).toBe(String(record.venueMemberId).trim()); });
test("member identity falls through nullish aliases in their original order", () => {
  expect(readVenueMemberIdFromRecord({ venueMemberId: null, venueId: undefined, VenueMemberId: " 47 ", VenueId: 99 })).toBe("47");
});
test.each([{}, [], "raw", 47, false])( "non-record member input %s retains an empty result", record => { expect(readVenueMemberIdFromRecord(record)).toBe(""); });
test("wire projection removes structured aliases and preserves raw credentials and nested references", () => {
  const rateConfig = { percent: 1 }, input = row(); Object.assign(input.accountData, { AccountId: 999, Provider: "RAY", Balance: 99, rateConfig });
  const saved = structuredClone(input), result = playerRowToAccountRecord(input);
  expect(result).toMatchObject({ accountId: 47, provider: "PB", balance: 3, token: "synthetic-token", gateway: "https://example.invalid", updateTime: 4 });
  expect(result).not.toHaveProperty("AccountId"); expect(result).not.toHaveProperty("Provider"); expect(result).not.toHaveProperty("Balance");
  expect(result.rateConfig).toBe(rateConfig); expect(input).toEqual(saved);
});
test("untrimmed empty venue extras remain untouched when no normalized value is added", () => {
  const input = row(); input.accountData = { venueMemberId: "  ", venueAccountName: "  " };
  const result = playerRowToAccountRecord(input); expect(result.venueMemberId).toBe("  "); expect(result.venueAccountName).toBe("  ");
});
test("row conversion preserves its original repeated accountData getter reads", () => {
  const input = row(), data = input.accountData; let reads = 0; Object.defineProperty(input, "accountData", { get() { reads++; return data; } });
  expect(playerRowToAccountRecord(input).token).toBe("synthetic-token"); expect(reads).toBe(4);
});
test.each([undefined, null, false, "raw", ["array"]])("invalid accountData %o is excluded from wire extras", accountData => {
  const input = { ...row(), accountData }; expect(playerRowToAccountRecord(input)).not.toHaveProperty("token");
});
test.each([0, undefined, NaN, "bad"])("wire timestamp %s retains the clock fallback", updatedAt => { expect(playerRowToAccountRecord({ ...row(), updatedAt }).updateTime).toBe(clock); });
test("wire account ID remains nullish rather than truthy fallback", () => { expect(playerRowToAccountRecord({ ...row(), id: 0, playerId: 99 }).accountId).toBe(0); });
test("patch conversion retains alias precedence and raw credential values", () => {
  const rateConfig = { percent: 1 }, record = { AccountId: "47", PlatformId: "12", PlatformName: " platform ", PlayerName: " player ", Provider: "PB", Balance: "3", UpdateTime: "4", token: false, rateConfig, venueId: " 99 " };
  const saved = structuredClone(record), patch = accountRecordToPlayerPatch(record);
  expect(patch).toMatchObject({ playerId: 47, platformId: 12, platformName: "platform", playerName: "player", provider: "PB", venueMemberId: "99", venueAccountKey: "pb:member:99", totalBalance: 3, updatedAt: 4 });
  expect(patch.accountData.token).toBe(false); expect(patch.accountData.rateConfig).toBe(rateConfig); expect(patch.accountData).not.toHaveProperty("Balance"); expect(record).toEqual(saved);
});
test.each([0, -1, "bad", Infinity])( "invalid platform ID %s retains null", platformId => { expect(accountRecordToPlayerPatch({ platformId }).platformId).toBeNull(); });
test("credit and balance keep their original numeric coercion including infinity", () => {
  expect(accountRecordToPlayerPatch({ credit: -1, balance: Infinity })).toMatchObject({ credit: -1, totalBalance: Infinity });
});
test("record spread retains own enumerable symbols without copying inherited extras", () => {
  const symbol = Symbol("synthetic"), record = Object.assign(Object.create({ inheritedToken: "skip" }), { accountId: 47, token: "keep", [symbol]: "symbol" });
  const patch = accountRecordToPlayerPatch(record); expect(patch.accountData[symbol]).toBe("symbol"); expect(patch.accountData).not.toHaveProperty("inheritedToken");
});
test("array records keep their existing spread behavior", () => { expect(accountRecordToPlayerPatch(["synthetic"]).accountData).toEqual({ 0: "synthetic" }); });
test("overlay merge preserves undefined own credentials rather than adding fallback rules", () => {
  const result = mergeJsonbAccountIntoPlayerPatch({ accountId: 99, token: undefined }, row());
  expect(result.playerId).toBe(99); expect(Object.hasOwn(result.accountData, "token")).toBe(true); expect(result.accountData.token).toBeUndefined();
});
test("overlay aliases do not override an existing non-nullish primary provider", () => {
  expect(mergeJsonbAccountIntoPlayerPatch({ Provider: "RAY" }, row()).provider).toBe("PB");
  expect(mergeJsonbAccountIntoPlayerPatch({ provider: null, Provider: "RAY" }, row()).provider).toBe("RAY");
});
test("record getter failures propagate the same object", () => {
  const failure = { synthetic: "getter" }, record = { get accountId() { throw failure; } };
  expect(() => accountRecordToPlayerPatch(record)).toThrow(failure);
});
