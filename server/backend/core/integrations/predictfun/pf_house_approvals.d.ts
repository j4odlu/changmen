export interface PfHouseApprovalBuilder { setApprovals(): unknown }
export interface PfHouseApprovalResponse { success?: unknown; cause?: unknown }
export declare function isPfHouseApprovalsSkipped(): boolean;
export declare function _resetHouseApprovalsStateForTests(): void;
export declare function ensureHouseApprovals(orderBuilder?: unknown): Promise<boolean>;
