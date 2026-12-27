/** Public JS service boundary; order validation, ownership and persistence stay in the service. */
export type FootballOrderServiceResult = { ok: true; info: unknown } | { ok: false; msg: string };
export declare function reservePodBet(body: unknown, user: unknown): Promise<FootballOrderServiceResult>;
export declare function finalizePodBet(body: unknown, user: unknown): Promise<FootballOrderServiceResult>;
export declare function saveFootballOrder(body: unknown, user: unknown): Promise<FootballOrderServiceResult>;
export declare function listFootballOrders(user: unknown, body?: unknown): Promise<FootballOrderServiceResult>;
export declare function listOpenFootballOrders(user: unknown, body?: unknown): Promise<FootballOrderServiceResult>;
export declare function listAdminFootballOrders(body?: Record<string, unknown>, userIds?: string[]): Promise<{
  date: string; list: Record<string, unknown>[]; total: number; todayStake: number; todayProfit: number;
}>;
export declare function deleteAdminFootballOrders(body?: Record<string, unknown>): Promise<{ deleted: unknown }>;
