export interface FootballRouteEnvelope { success: 0 | 1; msg: unknown; info: unknown }
export interface FootballRouteContext { user?: unknown }
export declare function isFootballOrderAction(action: unknown): boolean;
/** Service payloads and messages retain their original values without normalization. */
export declare function handleFootballOrderAction(action: unknown, body: unknown, ctx: FootballRouteContext | null | undefined): Promise<FootballRouteEnvelope | null>;
