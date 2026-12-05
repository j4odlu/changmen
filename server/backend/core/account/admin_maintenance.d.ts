export interface SharedVenuePlayer {
  playerId: number;
  userId: string;
  userName: string;
  platformName: string;
  playerName: string;
  venueMemberId: string;
  venueAccountName: string | undefined;
  deleted: boolean;
  createdAt: number;
  deletedAt: number | null;
  orderCount: number;
}

export interface SharedVenueAccountGroup {
  venueAccountKey: string;
  provider: string;
  venueMemberId: string;
  users: string[];
  activeUsers: string[];
  bothActive: boolean;
  players: SharedVenuePlayer[];
  suggestion: string;
}

export interface SharedVenueAccountsReport {
  generatedAt: number;
  total: number;
  bothActive: number;
  list: SharedVenueAccountGroup[];
}

export interface DuplicateOrderDetail {
  id: number;
  userId: string;
  userName: string;
  playerId: number;
  provider: string;
  status: string;
  money: number;
}

export interface DuplicateOrderGroup {
  kind: "same_user" | "cross_user";
  orderId: string;
  users: string[];
  userIds: string[];
  count: number;
  day: string;
  createAt: number;
  rows: DuplicateOrderDetail[];
  suggestion: string;
}

/** Existing plain-object buckets can expose inherited-name coercions as well as counts. */
export type DiagnosticBuckets = Record<string, unknown>;

export interface DuplicateOrderIdsReport {
  generatedAt: number;
  sameUserTotal: number;
  crossUserTotal: number;
  byPair: DiagnosticBuckets;
  byDay: DiagnosticBuckets;
  sameUser: DuplicateOrderGroup[];
  crossUser: DuplicateOrderGroup[];
}

export interface AdminMaintenanceReport {
  generatedAt: number;
  tips: string[];
  sharedVenueAccounts: SharedVenueAccountsReport;
  duplicateOrderIds: DuplicateOrderIdsReport;
}

export declare function listSharedVenueAccounts(): Promise<SharedVenueAccountsReport>;
export declare function listDuplicateOrderIds(): Promise<DuplicateOrderIdsReport>;
export declare function getAdminMaintenanceReport(): Promise<AdminMaintenanceReport>;
