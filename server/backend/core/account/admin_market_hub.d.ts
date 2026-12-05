import type { PermissionProfile } from "../auth/admin_auth.js";
import type { MarketHubRouteConfig } from "../esport-api/market_hub_route.js";

export declare function getAdminMarketHubRoute(caller?: PermissionProfile | null): MarketHubRouteConfig;
export declare function saveAdminMarketHubRoute(body?: Record<string, unknown>, caller?: PermissionProfile | null): MarketHubRouteConfig;
