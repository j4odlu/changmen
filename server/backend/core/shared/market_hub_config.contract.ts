import type * as configEntry from "../esport-api/market_hub_route.js";
import * as config from "../esport-api/market_hub_route_config.ts";
import type * as adminEntry from "../account/admin_market_hub.js";
import * as admin from "../account/admin_market_hub_service.ts";

const configBoundary: typeof configEntry = config;
const configReverse: typeof config = configBoundary;
const adminBoundary: typeof adminEntry = admin;
const adminReverse: typeof admin = adminBoundary;
const read: () => configEntry.MarketHubRouteConfig = config.getMarketHubRouteConfig;
const save: (input?: configEntry.MarketHubRouteInput) => configEntry.MarketHubRouteConfig = config.saveMarketHubRouteConfig;
const origin: string | null = config.normalizeMarketHubOrigin(null);
const users: string[] | null = config.parseMarketHubUserList(7);
const result: configEntry.MarketHubRouteConfig = admin.getAdminMarketHubRoute();
const defaultHub: "primary" | "secondary" = result.defaultHub;
// @ts-expect-error A missing or invalid user list returns null.
const alwaysUsers: string[] = config.parseMarketHubUserList(null);
// @ts-expect-error Allowed origins stay frozen arrays.
config.MARKET_HUB_ALLOWED_ORIGINS.push("fixture");
// @ts-expect-error The save entry reads an object and does not guard null.
config.saveMarketHubRouteConfig(null);
// @ts-expect-error A projected config only exposes the two supported defaultHub values.
const invalid: configEntry.MarketHubRouteConfig = { primaryOrigin: "fixture", secondaryOrigin: "fixture", primaryUsers: [], defaultHub: "other" };
void [configBoundary, configReverse, adminBoundary, adminReverse, read, save, origin, users, defaultHub, alwaysUsers, invalid];
