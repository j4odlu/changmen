import type * as entry from "./sport_list_cache.js";
import * as native from "./sport_list_disk_cache.ts";
const boundary: typeof entry = native;
const reverse: typeof native = boundary;
const file: string = native.sportListCachePath(" MLB ");
const snapshot: entry.SportListDiskSnapshot | null = native.readFreshSportListCache("mlb", "100");
const ttl: number = native.SPORT_DISK_TTL_MS;
const written: void = native.writeSportListCache("mlb", Object.freeze([{ ID: 1 }]), "raw-time");
native.clearSportListCache("mlb");
declare const row: entry.SportListDiskSnapshot;
// @ts-expect-error Raw cached rows require narrowing.
const title: string = row.rows[0].Title;
// @ts-expect-error Disk operations retain synchronous returns.
const pending: Promise<void> = native.writeSportListCache("mlb", []);
void [boundary, reverse, file, snapshot, ttl, written, title, pending];
