import { isAdminUser } from "../auth/admin_auth.js";
import {
  getMarketHubRouteConfig,
  saveMarketHubRouteConfig,
} from "../esport-api/market_hub_route.js";

import type { PermissionProfile } from "../auth/admin_auth.js";
import type { MarketHubRouteConfig } from "../esport-api/market_hub_route.js";

export function getAdminMarketHubRoute(caller: PermissionProfile | null = null): MarketHubRouteConfig {
  if (caller && !isAdminUser(caller))
    throw new Error("无管理员权限");
  return getMarketHubRouteConfig();
}

/** @param {Record<string, unknown>} body */
export function saveAdminMarketHubRoute(body: Record<string, unknown> = {}, caller: PermissionProfile | null = null): MarketHubRouteConfig {
  if (!caller || !isAdminUser(caller))
    throw new Error("无管理员权限");
  return saveMarketHubRouteConfig(body);
}
