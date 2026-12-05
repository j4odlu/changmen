import type { PermissionProfile } from "../auth/admin_auth.js";
export declare const PF_MEMBERSHIP_REMOVED_MSG: "PredictFun 会员中转已下线：不再开通 house 账号、充值或 Changmencodefee。请等待自有账号下注接入。";
/** @deprecated Retired endpoints reject after the existing unified admin check. */
export declare function listAdminPredictFunMembers(caller?: PermissionProfile | null): Promise<never>;
export declare function getAdminPredictFunFeeConfig(caller?: PermissionProfile | null): Promise<never>;
export declare function saveAdminPredictFunFeeConfig(body?: unknown, caller?: PermissionProfile | null): Promise<never>;
export declare function ensurePredictFunHouseAccount(userId?: unknown, caller?: PermissionProfile | null): Promise<never>;
export declare function rechargeAdminPredictFunMember(userId?: unknown, accountId?: unknown, body?: unknown, caller?: PermissionProfile | null): Promise<never>;
export declare function listAdminPredictFunMoneyLogs(userId?: unknown, accountId?: unknown, body?: unknown, caller?: PermissionProfile | null): Promise<never>;
export declare function listAdminPredictFunMemberOrders(userId?: unknown, accountId?: unknown, caller?: PermissionProfile | null): Promise<never>;
