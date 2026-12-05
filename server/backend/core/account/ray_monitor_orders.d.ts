import type { ClientOrderProjection } from "./order/dto.js";
/** IDs are validated by the existing runtime guard; player and owner are forwarded unchanged. */
export declare function listRayMonitorOrders(playerId: unknown, userId: unknown, orderIds?: unknown): Promise<ClientOrderProjection[]>;
