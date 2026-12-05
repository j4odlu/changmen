/** Public JS host boundary; matcher/collector implementation types stay in their own checks. */
export { getPlatform, setPlatform } from "@changmen/storage/platform_storage";
export { readJsonFile as readJson, writeJsonFile as writeJson } from "@changmen/storage/json_file_store";
export {
  getProfileById as getUserById, updateProfileSetting as updateUserSetting,
  listAccountsForUser as getAccountsForUser, replaceAccountsForUser as setAccountsForUser,
  updateAccountForUser, removeAccountForUser,
} from "../db/store.js";
import { getPlatform, setPlatform } from "@changmen/storage/platform_storage";
import { readJsonFile as readJson, writeJsonFile as writeJson } from "@changmen/storage/json_file_store";
import {
  getProfileById as getUserById, updateProfileSetting as updateUserSetting,
  listAccountsForUser as getAccountsForUser, replaceAccountsForUser as setAccountsForUser,
  updateAccountForUser, removeAccountForUser,
} from "../db/store.js";
export declare const DATA_DIR: string;
export declare function ensureSeed(): void;
export declare function getUserByToken(token: unknown): Promise<ReturnType<typeof getUserById> | null>;
export declare function resolveUserIdentityByToken(token: unknown): Promise<{ userId: string; userName: string } | null>;
export declare function saveMatches(provider: unknown, matchs: unknown): void;
export declare function patchCollectorMatchClientIds(clientRows: unknown): unknown;
export declare function removeCollectorPlatformMatch(platform: unknown, sourceMatchId: unknown): unknown;
export declare function saveBets(provider: unknown, matchId: unknown, bets: unknown, matchResult?: unknown): void;
export declare function saveLiveTimer(provider: unknown, timer: unknown): Promise<void>;
export declare function isUserSettingKey(key: unknown): boolean;
export declare function getUserSetting(userId: unknown, key: unknown): unknown;
export declare function setUserSetting(userId: unknown, key: unknown, content: unknown): unknown;
export declare function getCollectorFullSnapshot(): { matchesRaw: unknown; bets: unknown; timers: unknown };
export declare function getCollectorHotSnapshot(): { matchesRaw: unknown; bets: unknown; timers: unknown };
export declare function getCollectorMemoryStats(): unknown;
export declare function hydrateCollectorHotSnapshot(snapshot?: { matchesRaw?: unknown; bets?: unknown; timers?: unknown }): void;
export declare function buildMatchList(): Promise<unknown[]>;
export declare function buildBaseballMatchList(): Promise<unknown[]>;
export declare function buildFootballMatchList(): Promise<unknown[]>;
export declare function buildTennisMatchList(): Promise<unknown[]>;
export declare function buildBasketballMatchList(): Promise<unknown[]>;
export declare function getMatchDefaultOdds(matchIds: unknown): Promise<unknown>;
export declare function getDefaultOddsSingle(betId: unknown, team: unknown): Promise<unknown>;
export declare function parseKvContent(raw: unknown): unknown;
declare const store: {
  DATA_DIR: typeof DATA_DIR; ensureSeed: typeof ensureSeed;
  getUserByToken: typeof getUserByToken; resolveUserIdentityByToken: typeof resolveUserIdentityByToken;
  getUserById: typeof getUserById; updateUserSetting: typeof updateUserSetting;
  getPlatform: typeof getPlatform; setPlatform: typeof setPlatform;
  saveMatches: typeof saveMatches; saveBets: typeof saveBets; saveLiveTimer: typeof saveLiveTimer;
  isUserSettingKey: typeof isUserSettingKey; getUserSetting: typeof getUserSetting; setUserSetting: typeof setUserSetting;
  getAccountsForUser: typeof getAccountsForUser; setAccountsForUser: typeof setAccountsForUser;
  updateAccountForUser: typeof updateAccountForUser; removeAccountForUser: typeof removeAccountForUser;
  parseKvContent: typeof parseKvContent;
  buildMatchList: typeof buildMatchList; buildBaseballMatchList: typeof buildBaseballMatchList;
  buildFootballMatchList: typeof buildFootballMatchList; buildTennisMatchList: typeof buildTennisMatchList;
  buildBasketballMatchList: typeof buildBasketballMatchList;
  getCollectorHotSnapshot: typeof getCollectorHotSnapshot; getCollectorFullSnapshot: typeof getCollectorFullSnapshot;
  getCollectorMemoryStats: typeof getCollectorMemoryStats; hydrateCollectorHotSnapshot: typeof hydrateCollectorHotSnapshot;
  patchCollectorMatchClientIds: typeof patchCollectorMatchClientIds; removeCollectorPlatformMatch: typeof removeCollectorPlatformMatch;
  getMatchDefaultOdds: typeof getMatchDefaultOdds; getDefaultOddsSingle: typeof getDefaultOddsSingle;
  readJson: typeof readJson; writeJson: typeof writeJson;
};
export default store;
