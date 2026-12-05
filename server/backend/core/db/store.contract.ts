import type * as entry from "./store.js";
import * as native from "./profile_store.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const profiles: entry.CachedProfile[] = native.listProfiles();
const raw: entry.ProfileRow[] = native.listProfileRows();
const accounts: entry.AccountRecord[] = native.listAccountsForUser(7);
const saved: Promise<entry.AccountRecord[]> = native.saveAccountsTransactionForUser("u", [{ accountId: 7 }], async snapshot => {
  const existing: entry.AccountRecord[] = snapshot.existing;
  const players: readonly Record<string, unknown>[] = snapshot.players;
  void players;
  return existing;
});
const mutated: Promise<entry.AccountRecord[]> = native.mutateAccountsForUser("u", Object.freeze([7]), ({ existing }) => existing);
const updated: Promise<entry.AccountRecord | null> = native.updateAccountForUser("u", 7, { balance: "10" }, { preserveBalance: true });
const setting: string | null | undefined = native.getUserSetting("u", "USERCONFIG");
const matches: Promise<entry.ClientMatchProjection[] | null> = native.loadClientMatchesFromDb();
const stats: entry.MemoryCacheStats = native.getMemoryCacheStats();
declare const profile: entry.CachedProfile;
// @ts-expect-error Raw stored settings must be narrowed before reading fields.
const target: boolean = profile.setting.BetTarget;
// @ts-expect-error Raw account values are not automatically normalized to numbers.
const balance: number = accounts[0].balance;
// @ts-expect-error Account publication waits for the transaction.
const immediate: entry.AccountRecord[] = native.replaceAccountsForUser("u", []);
// @ts-expect-error Transform callbacks must remain callable.
native.saveAccountsTransactionForUser("u", [], {});
void [boundary, reverse, profiles, raw, saved, mutated, updated, setting, matches, stats, target, balance, immediate];
