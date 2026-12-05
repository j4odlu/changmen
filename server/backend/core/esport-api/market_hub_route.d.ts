export interface MarketHubRouteInput {
  primaryOrigin?: unknown;
  secondaryOrigin?: unknown;
  primaryUsers?: unknown;
  defaultHub?: unknown;
}

export interface MarketHubRouteConfig {
  primaryOrigin: string;
  secondaryOrigin: string;
  primaryUsers: string[];
  defaultHub: "primary" | "secondary";
  updatedAt?: number;
}

export declare const MARKET_HUB_ALLOWED_ORIGINS: readonly string[];
export declare const MARKET_HUB_DEFAULT_PRIMARY_ORIGIN: string;
export declare const MARKET_HUB_DEFAULT_SECONDARY_ORIGIN: string;
export declare const MARKET_HUB_DEFAULT_PRIMARY_USERS: readonly string[];
export declare function normalizeMarketHubOrigin(raw: unknown): string | null;
export declare function parseMarketHubUserList(raw: unknown): string[] | null;
export declare function getMarketHubRouteConfig(): MarketHubRouteConfig;
export declare function resolveMarketHubOriginForUser(userName: unknown): string;
export declare function saveMarketHubRouteConfig(input?: MarketHubRouteInput): MarketHubRouteConfig;
