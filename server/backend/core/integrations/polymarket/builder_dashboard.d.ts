import type { PermissionProfile } from "../../auth/admin_auth.js";
/** Read-only builder report boundary; account compilation does not load client SDK types. */
export declare function buildPolymarketAddressUserIndex(profiles?: readonly Record<string, unknown>[]): Map<string, string>;
export declare function buildPolymarketTradeUserIndex(input?: { playerRows?: readonly Record<string, unknown>[]; profiles?: readonly Record<string, unknown>[] }): { byAddress: Map<string, string>; byOwner: Map<string, string> };
export declare function utcDayRange(dateKey: unknown): { startMs: number; endMs: number };
export declare function utcWeekRange(anchorDateKey: unknown): { startMs: number; endMs: number };
export declare function utcMonthRange(monthKey: unknown): { startMs: number; endMs: number };
export declare function getPolymarketBuilderDashboard(body?: Record<string, unknown>, caller?: PermissionProfile | null): Promise<unknown>;
