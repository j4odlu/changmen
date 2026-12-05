export interface CreateTagOptions { venueMemberId?: unknown; provider?: unknown }
/** Storage values remain raw until the existing business rules explicitly convert them. */
export interface CreatedTagPlayer { playerId: unknown; playerName: unknown; platformId: unknown; platformName: unknown; venueMemberId: unknown; provider: unknown }
export interface StoredPlayerDisplay { id: unknown; ownerUserId: unknown; platformId: unknown; platformName: unknown; playerName: unknown; credit: unknown; totalBalance: unknown; createdAt: unknown; updatedAt: unknown }
export interface MoneyLogDto {
  logId: number; ID: number; playerId: unknown; PlayerID: unknown;
  type: unknown; Type: unknown; money: number; Money: number;
  currency: unknown; Currency: unknown; description: unknown; Description: unknown; Remark: unknown;
  isAuto: 0 | 1; IsAuto: 0 | 1; createAt: number; CreateAt: number; updatedAt: unknown;
}
export interface MoneyLogPage { list: MoneyLogDto[]; data: MoneyLogDto[]; total: number; RecordCount: number; pageIndex: unknown; pageSize: unknown }
export declare function listTagPlatforms(): Promise<{ ID: number; Name: string }[]>;
export declare function createTagPlatform(platformName: unknown, playerName: unknown, ownerUserId: unknown, opts?: CreateTagOptions): Promise<CreatedTagPlayer | null>;
export declare function getPlayer(playerId: unknown): Promise<StoredPlayerDisplay | null>;
export declare function updatePlayerBalance(playerId: unknown, balance: unknown, ownerUserId: unknown): Promise<unknown>;
export declare function debitPlayerBalance(playerId: unknown, amount: unknown, ownerUserId: unknown): Promise<unknown>;
export declare function creditPlayerBalance(playerId: unknown, amount: unknown, ownerUserId: unknown): Promise<unknown>;
export declare function rechargePlayerBalanceWithMoneyLog(opts: unknown): Promise<unknown>;
export declare function claimCreditPfPendingOrder(playerId: unknown, orderId: unknown, ownerUserId: unknown): Promise<unknown>;
export declare function adjustPfSellProceedsAfterFee(playerId: unknown, ownerUserId: unknown, params: unknown): Promise<unknown>;
export declare function syncPlayerDisplayName(playerId: unknown, platformName: unknown, ownerUserId: unknown): Promise<unknown>;
export declare function batchSyncPlayerDisplayNames(updates: unknown, ownerUserId: unknown): Promise<boolean>;
export declare function saveUserLog(userId: unknown, title: unknown, data: unknown): Promise<unknown>;
export declare function deletePlayer(playerId: unknown, description: unknown, ownerUserId: unknown): Promise<boolean>;
export declare function deletePlayerData(playerId: unknown, userId: unknown): Promise<void>;
export declare function removeAccountFromKv(): void;
export declare function listMoneyLogs(playerId: unknown, pageIndex?: unknown, pageSize?: unknown, userId?: unknown): Promise<MoneyLogPage>;
export declare function getMoneyLog(logId: unknown, userId: unknown): Promise<MoneyLogDto | null>;
export declare function saveMoneyLog(payload: Record<string, unknown>, userId: unknown): Promise<MoneyLogDto | null>;
export declare function deleteMoneyLog(logId: unknown, userId: unknown): Promise<unknown>;
export declare function getAccountsFromKv(): never[];
export declare function ensureSeed(): Promise<void>;
export declare function prunePlayersNotInList(ownerUserId: unknown, keepPlayerIds: unknown): Promise<unknown>;
