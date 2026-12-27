/** Raw persistence values retain their existing conversion and validation at each business boundary. */
export type ProfileRow = Record<string, unknown>;
export type AccountRecord = Record<string, unknown>;
export interface CachedProfile {
  id: string; userName: unknown; isAdmin: boolean; role: unknown; teamId: unknown; setting: unknown;
}
export interface AccountSnapshot { existing: AccountRecord[]; players: readonly Record<string, unknown>[] }
export type AccountTransform = (snapshot: AccountSnapshot) => unknown | PromiseLike<unknown>;
export interface ClientMatchProjection {
  ID: number; Title: unknown; Game: unknown; GameID: number; StartTime: number;
  BO: number; Round: number; RoundStart: number; Reverse: unknown[];
  Matchs: unknown; Bets: unknown; HomeGbTeamId: unknown; AwayGbTeamId: unknown;
  PmSport: object | undefined; built_at: unknown;
}
export interface MemoryCacheStats {
  profiles: number; accountsCache: number; clientMatches: number;
  clientMatchesCacheKey: unknown; clientMatchesCacheAgeMs: number;
  approxJsonBytes: { clientMatches: number };
}
export declare function evictArchivedProfile(uid: string): Promise<void>;
export declare function getProfileById(uid: unknown): CachedProfile | null;
export declare function getProfileByName(userName: unknown): CachedProfile | null;
export declare function listProfiles(): CachedProfile[];
export declare function listProfileRows(): ProfileRow[];
export declare function upsertProfile(profile: ProfileRow): void;
export declare function updateProfileSetting(uid: unknown, patch: unknown): Promise<CachedProfile | null>;
export declare function loadProfileById(uid: unknown): Promise<CachedProfile | null>;
export declare function pullProfilesFromDb(): Promise<void>;
export declare function listAccountsForUser(uid: unknown): AccountRecord[];
export declare function loadAccountsForUser(uid: unknown): Promise<AccountRecord[]>;
export declare function loadAccountsForUserStrict(uid: unknown): Promise<AccountRecord[]>;
export declare function refreshAccountsFromRdsIfEmpty(uid: unknown): Promise<AccountRecord[]>;
export declare function prepareAccountsForSave(uid: unknown): Promise<AccountRecord[]>;
export declare function countAccounts(): number;
export declare function replaceAccountsForUser(uid: unknown, accounts: unknown): Promise<AccountRecord[]>;
export declare function saveAccountsTransactionForUser(uid: unknown, accounts: unknown, prepare: AccountTransform): Promise<AccountRecord[]>;
export declare function updateAccountForUser(uid: unknown, accountId: unknown, updates: unknown, options?: { preserveBalance?: boolean }): Promise<AccountRecord | null>;
export declare function mutateAccountsForUser(uid: unknown, accountIds: readonly unknown[], transform: AccountTransform): Promise<AccountRecord[]>;
export declare function removeAccountForUser(uid: unknown, accountId: unknown): boolean;
export declare function setUserSetting(uid: unknown, key: unknown, content: unknown): Promise<void>;
export declare function getUserSetting(uid: unknown, key: unknown): string | null | undefined;
export declare function countUserSettings(): number;
export declare function getClientMatches(): ClientMatchProjection[] | null;
export declare function removeClientMatchFromMemory(clientMatchId: unknown): void;
export declare function loadClientMatchesFromDb(): Promise<ClientMatchProjection[] | null>;
export declare function getMemoryCacheStats(): MemoryCacheStats;
