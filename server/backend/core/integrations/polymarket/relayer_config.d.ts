export interface PolymarketRelayerApiKeyAuth { RELAYER_API_KEY: string; RELAYER_API_KEY_ADDRESS: string }
export interface PolymarketBuilderCredentials { key: string; secret: string; passphrase: string }
export type PolymarketRelayerAuthMode = "relayer_api_key" | "builder_hmac";
export function loadPolymarketRelayerApiKeyAuth(): PolymarketRelayerApiKeyAuth | undefined;
export function loadPolymarketBuilderCreds(): PolymarketBuilderCredentials | undefined;
export function getPolymarketRelayerAuthMode(): PolymarketRelayerAuthMode | null;
export function getPolymarketRelayerUrl(): string;
export function isPolymarketRelayerConfigured(): boolean;
