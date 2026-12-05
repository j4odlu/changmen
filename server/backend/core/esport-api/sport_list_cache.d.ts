export declare const SPORT_DISK_TTL_MS: number;
export interface SportListDiskSnapshot { at: number; rows: unknown[]; cacheKey: string }
export declare function sportListCachePath(cacheKey: unknown): string;
export declare function readSportListCache(cacheKey: unknown): SportListDiskSnapshot | null;
export declare function clearSportListCache(cacheKey: unknown): void;
export declare function writeSportListCache(cacheKey: unknown, rows: unknown, at?: unknown): void;
export declare function readFreshSportListCache(cacheKey: unknown, ttlMs?: unknown): SportListDiskSnapshot | null;
