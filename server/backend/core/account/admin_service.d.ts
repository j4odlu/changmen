import type { PermissionProfile } from "../auth/admin_auth.js";
export declare function parseFormBool(value: unknown): boolean;
export declare function sanitizeAccountForAdmin(raw: unknown): unknown;
export {
  listAdminPredictFunMembers,
  getAdminPredictFunFeeConfig,
  saveAdminPredictFunFeeConfig,
  ensurePredictFunHouseAccount,
  rechargeAdminPredictFunMember,
  listAdminPredictFunMoneyLogs,
  listAdminPredictFunMemberOrders,
} from "./admin_pf.js";
export {
  listAdminOrders,
  parseAdminOrderIdList,
  deleteAdminOrders,
  listAdminOrdersMatrix,
  listAdminOrderLogs,
} from "./admin_orders.js";
export {
  getAdminMaintenanceReport,
  listDuplicateOrderIds,
  listSharedVenueAccounts,
} from "./admin_maintenance.js";
export {
  getAdminMarketHubRoute,
  saveAdminMarketHubRoute,
} from "./admin_market_hub.js";

export declare function sanitizeSettingForAdmin(raw: unknown): Record<string, unknown>;
export declare function redactAdminConfigValue(value: unknown): unknown;
export declare function profileSettingForAdmin(row: unknown): Record<string, unknown>;
export declare function getAdminUserConfigDetail(userId: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function getAdminDashboard(dateKey?: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function listAdminUsers(dateKey?: unknown, caller?: PermissionProfile | null): Promise<unknown[]>;
export declare function getAdminUserDetail(userId: unknown, dateKey?: unknown): Promise<unknown>;
export declare function createAdminUser(userName: unknown, password: unknown): Promise<unknown>;
export declare function deleteAdminUser(userId: unknown, operatorUserId?: unknown): Promise<unknown>;
export declare function renameAdminUser(userId: unknown, userName: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function resetAdminUserPassword(userId: unknown, password: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function getAdminUserTradeAccounts(userId: unknown, provider: unknown, caller?: PermissionProfile | null): Promise<unknown[]>;
export declare function listAdminAccounts(caller?: PermissionProfile | null): Promise<unknown[]>;
export declare function updateAdminAccountMultiply(userId: unknown, accountId: unknown, multiply: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function updateAdminAccountFields(userId: unknown, accountId: unknown, patch?: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function updateAdminUserBetTarget(userId: unknown, betTarget: unknown, caller?: PermissionProfile | null): Promise<unknown>;
export declare function assertProfileActive(userId?: unknown): Promise<void>;
export declare function setAdminUserAdmin(userId: unknown, isAdmin: unknown, operatorUserId?: unknown): Promise<unknown>;
export declare function setAdminUserRole(userId: unknown, role: unknown, teamId?: unknown, operatorUserId?: unknown): Promise<unknown>;
export declare function listTeams(caller?: PermissionProfile | null): Promise<unknown>;
export declare function upsertTeam(id: unknown, name: unknown, parentTeamId?: unknown): Promise<unknown>;
export declare function deleteTeam(id: unknown): Promise<unknown>;
export declare function getPlatformAnalytics(body?: Record<string, unknown>, caller?: PermissionProfile | null): Promise<unknown>;
export declare function getValueBetOrderAnalytics(body?: Record<string, unknown>, caller?: PermissionProfile | null): Promise<unknown>;
export declare function getBetProfitAnalytics(body?: Record<string, unknown>, caller?: PermissionProfile | null): Promise<unknown>;
export declare function getPolymarketBuilderDashboard(body?: Record<string, unknown>, caller?: PermissionProfile | null): Promise<unknown>;
